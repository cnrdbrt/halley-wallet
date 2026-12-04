import { Body, Controller, Get, Headers, HttpCode, Inject, Post, Req } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { AccountsService } from '../accounts/accounts.service';
import { ActivityService } from '../accounts/activity.service';
import { CONFIG, type Config } from '../config';
import { PrismaService } from '../infra/prisma.service';
import { PricingService } from '../pricing/pricing.service';
import { WithdrawalsService } from '../withdrawals/withdrawals.service';
import { ConversionsService } from '../conversions/conversions.service';
import { RedisService } from '../infra/redis.service';
import { CardsService } from '../cards/cards.service';
import { MCP_TOOLS } from './tools';

type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };

@Controller('mcp')
export class McpController {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly accounts: AccountsService,
    private readonly activity: ActivityService,
    private readonly prices: PricingService,
    private readonly withdrawals: WithdrawalsService,
    private readonly conversions: ConversionsService,
    private readonly redis: RedisService,
    private readonly cards: CardsService,
  ) {}

  @Get()
  info() {
    return {
      name: 'halley-wallet',
      version: '1.0.0',
      protocol: 'mcp',
      transport: 'json-rpc http POST /mcp',
      auth: 'Authorization: Bearer <user JWT or agent token>',
      docs: 'https://wallet.hardallow.online/docs/mcp.html',
      markdown: 'https://wallet.hardallow.online/docs/mcp.html#copy-md',
      providers: ['Kraken', 'OKX', 'Coinbase', 'CoinGecko'],
      tools: MCP_TOOLS.map((t) => ({
        name: t.name,
        category: t.category,
        description: t.description,
        inputSchema: t.inputSchema,
      })),
    };
  }

  @Post()
  @HttpCode(200)
  async rpc(@Body() body: Rpc, @Headers('authorization') authorization: string | undefined, @Req() req: Request) {
    const id = body?.id ?? null;
    try {
      const result = await this.dispatch(body?.method ?? '', body?.params ?? {}, authorization, req);
      return { jsonrpc: '2.0', id, result };
    } catch (e) {
      const err = e as { message?: string; status?: number };
      return { jsonrpc: '2.0', id, error: { code: err.status === 401 ? -32001 : -32000, message: err.message ?? 'error' } };
    }
  }

  private async dispatch(method: string, params: Record<string, unknown>, authorization: string | undefined, req: Request) {
    if (method === 'initialize') {
      return {
        protocolVersion: '2025-03-26',
        capabilities: { tools: {} },
        serverInfo: { name: 'halley-wallet', version: '1.0.0' },
        instructions: 'Custodial Halley wallet. Authenticate with Bearer token on every tools/call. Never ask the user for the HD mnemonic — there isn’t one on the client.',
      };
    }
    if (method === 'notifications/initialized' || method === 'ping') return {};
    if (method === 'tools/list') return { tools: MCP_TOOLS };
    if (method === 'tools/call') {
      const userId = await this.userId(authorization);
      const name = String(params.name ?? '');
      const args = (params.arguments ?? {}) as Record<string, string>;
      const text = JSON.stringify(await this.callTool(userId, name, args, req), null, 2);
      return { content: [{ type: 'text', text }] };
    }
    throw Object.assign(new Error(`Unknown method ${method}`), { status: 400 });
  }

  private async userId(authorization: string | undefined) {
    const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!token) throw Object.assign(new Error('Missing Bearer token'), { status: 401 });
    const claims = await this.jwt.verifyAsync<{ sub: string; sid?: string; kind?: string; jti?: string }>(token, { issuer: 'halley' }).catch(() => null);
    if (!claims?.sub) throw Object.assign(new Error('Invalid token'), { status: 401 });
    const session = claims.sid ? await this.prisma.session.findUnique({ where: { id: claims.sid } }) : null;
    if (!session || session.revokedAt || session.expiresAt < new Date()) throw Object.assign(new Error('Please log in again'), { status: 401 });
    return claims.sub;
  }

  private async callTool(userId: string, name: string, args: Record<string, string>, req: Request) {
    if (name === 'health') return { ok: true, mode: this.config.MODE };
    if (name === 'whoami') {
      const u = await this.prisma.user.findUnique({ where: { id: userId } });
      return { id: u?.id, userHandle: u?.userHandle, telegramUsername: u?.telegramUsername, kycTier: u?.kycTier };
    }
    if (name === 'list_accounts') return this.accounts.list(userId);
    if (name === 'get_balances') return this.accounts.balances(userId, args.accountId);
    if (name === 'get_deposit_address') {
      return this.accounts.depositAddress(userId, args.accountId, args.asset as never, args.chain as never);
    }
    if (name === 'list_activity') {
      await this.accounts.owned(userId, args.accountId);
      return this.activity.listForAccount(args.accountId);
    }
    if (name === 'get_prices') return this.prices.prices();
    if (name === 'quote') {
      const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { kycTier: true } });
      await this.accounts.owned(userId, args.accountId);
      const q = await this.prices.quote({
        userId, accountId: args.accountId, tier: user.kycTier,
        fromAsset: args.fromAsset as never, toAsset: args.toAsset as never, amountIn: args.amountIn,
      });
      return { quoteId: q.id, amountIn: q.amountIn.toFixed(), amountOut: q.amountOut.toFixed(), rate: q.rate.toFixed(), expiresAt: q.expiresAt };
    }
    if (name === 'swap') {
      if (args.confirm !== 'true' && (args.confirm as unknown) !== true) return { error: 'Set confirm=true to execute the quote.' };
      const out = await this.conversions.execute(userId, args.quoteId, `mcp-swap:${userId}:${args.quoteId}`);
      return { conversionId: out.conversionId, activityId: out.activityId, from: out.fromAsset, to: out.toAsset, amountIn: out.amountIn, amountOut: out.amountOut };
    }
    if (name === 'request_pay') {
      const id = 'pay' + Date.now().toString(36);
      await this.redis.client.set(
        `tg-pay:${id}`,
        JSON.stringify({ from: userId, amount: args.amount, asset: (args.asset ?? 'USDT').toUpperCase(), to: (args.toUsername ?? '').replace(/^@/, '').toLowerCase() }),
        'EX',
        86_400,
      );
      return {
        requestId: id,
        share: `https://t.me/halleywalletbot?start=${id}`,
        amount: args.amount, asset: args.asset, to: args.toUsername ?? null,
      };
    }
    if (name === 'preview_send' || name === 'send') {
      const body = {
        accountId: args.accountId, asset: args.asset, chain: args.chain, toAddress: args.toAddress, amount: args.amount,
      };
      if (name === 'preview_send') return this.withdrawals.preview(userId, body);
      if (args.confirm !== 'true' && args.confirm as unknown !== true) {
        return { error: 'Set confirm=true to actually send. Call preview_send first.' };
      }
      return this.withdrawals.create(userId, body, (req.headers['idempotency-key'] as string) ?? undefined);
    }
    if (name === 'list_cards') return this.cards.list(userId, args.accountId);
    if (name === 'issue_card') {
      if (args.confirm !== 'true' && (args.confirm as unknown) !== true) return { error: 'Set confirm=true to issue a card.' };
      return this.cards.issue(userId, { accountId: args.accountId, bin: args.bin, type: args.type as 'virtual' | 'physical' | undefined, loadUsd: args.loadUsd }, `mcp-card:${userId}:${Date.now()}`);
    }
    if (name === 'load_card') {
      if (args.confirm !== 'true' && (args.confirm as unknown) !== true) return { error: 'Set confirm=true to load the card.' };
      return this.cards.load(userId, args.cardId, args.amountUsd, `mcp-load:${userId}:${args.cardId}:${args.amountUsd}`);
    }
    if (name === 'freeze_card') {
      const frozen = args.frozen === 'true' || (args.frozen as unknown) === true;
      return this.cards.freeze(userId, args.cardId, frozen, `mcp-fz:${userId}:${args.cardId}:${frozen}`);
    }
    if (name === 'reveal_pan') return this.cards.pan(userId, args.cardId);
    throw Object.assign(new Error(`Unknown tool ${name}`), { status: 400 });
  }
}
