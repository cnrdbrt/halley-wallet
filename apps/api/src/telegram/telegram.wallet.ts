import { Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { AccountsService } from '../accounts/accounts.service';
import { CONFIG, type Config } from '../config';
import { Inject } from '@nestjs/common';
import { PrismaService } from '../infra/prisma.service';
import { RedisService } from '../infra/redis.service';
import { PricingService } from '../pricing/pricing.service';
import { WithdrawalsService } from '../withdrawals/withdrawals.service';
import { ConversionsService } from '../conversions/conversions.service';
import { MIN_WITHDRAWAL, type AssetSymbol } from '@halley/shared';

const EX = `${MIN_WITHDRAWAL.USDT} USDT`;

type TgMsg = { chat: { id: number; username?: string }; from?: { id: number; username?: string }; text?: string };
type TgCb = { id: string; data?: string; from: { id: number; username?: string }; message?: { chat: { id: number } } };
type TgIq = { id: string; query: string; from: { id: number; username?: string } };

const CHAIN: Record<string, string> = { USDT: 'tron', TRX: 'tron', SOL: 'sol', BNB: 'bnb' };

@Injectable()
export class TelegramWalletBot {
  private readonly log = new Logger('TgWallet');

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly accounts: AccountsService,
    private readonly prices: PricingService,
    private readonly withdrawals: WithdrawalsService,
    private readonly conversions: ConversionsService,
  ) {}

  private token() {
    return this.config.TELEGRAM_BOT_TOKEN ?? '';
  }

  private async api(method: string, body: Record<string, unknown>) {
    const res = await fetch(`https://api.telegram.org/bot${this.token()}/${method}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const json = (await res.json()) as { ok: boolean; result?: unknown; description?: string };
    if (!json.ok) throw new Error(json.description ?? method);
    return json.result;
  }

  send(chatId: string | number, text: string, extra: Record<string, unknown> = {}) {
    return this.api('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', ...extra });
  }

  menu() {
    return {
      keyboard: [
        [{ text: '💰 Balance' }, { text: '📈 Quote' }],
        [{ text: '⬆️ Send' }, { text: '⇄ Swap' }],
        [{ text: '🏦 Withdraw' }, { text: '📩 Request' }],
      ],
      resize_keyboard: true,
    };
  }

  async user(chatId: string) {
    return this.prisma.user.findUnique({ where: { telegramChatId: chatId } });
  }

  async mainAccount(userId: string) {
    const list = await this.accounts.list(userId);
    return list[0];
  }

  async onMessage(msg: TgMsg) {
    const chatId = String(msg.chat.id);
    const text = (msg.text ?? '').trim();
    const uname = (msg.from?.username ?? '').toLowerCase();
    const me = await this.user(chatId);

    if (/^\/start(?:@\w+)?(?:\s|$)/i.test(text)) {
      const payload = text.replace(/^\/start(?:@\w+)?\s*/i, '').trim();
      if (payload.toLowerCase().startsWith('pay') || payload.toLowerCase().startsWith('ask')) {
        await this.openPay(chatId, payload, me?.id);
        return 'handled';
      }
      if (me && !payload) {
        await this.welcome(chatId, me.userHandle ?? uname);
        return 'handled';
      }
      return; // caller handles link-code bind
    }

    if (!me) {
      await this.send(chatId, `Vinculá Telegram en Halley primero (cuenta → Telegram) y volvé.\nhttps://wallet.hardallow.online`);
      return 'handled';
    }

    const cmd = text.replace(/^\//, '').split(/\s+/)[0].toLowerCase();
    const rest = text.replace(/^\s*\/?\S+\s*/, '');
    const map: Record<string, string> = {
      '💰': 'balance', 'balance': 'balance', 'bal': 'balance',
      '📈': 'quote', 'quote': 'quote', 'px': 'quote', 'precio': 'quote',
      '⬆️': 'send', 'send': 'send', 'enviar': 'send',
      '⇄': 'swap', 'swap': 'swap', 'convert': 'swap',
      '🏦': 'withdraw', 'withdraw': 'withdraw', 'retirar': 'withdraw',
      '📩': 'request', 'request': 'request', 'pedir': 'request', 'invoice': 'request',
      'help': 'help', 'menu': 'menu', 'start': 'menu',
    };
    const key = map[cmd] ?? map[text.split(/\s+/)[0]] ?? (map[text] ? map[text] : '');

    try {
      if (key === 'menu' || key === 'help' || text === '/help') return void (await this.welcome(chatId, me.userHandle ?? uname));
      if (key === 'balance' || /^💰/.test(text)) return void (await this.cmdBalance(chatId, me.id));
      if (key === 'quote' || /^📈/.test(text)) return void (await this.cmdQuote(chatId, rest || text.replace(/^📈\s*/, '')));
      if (key === 'send' || /^⬆️/.test(text)) return void (await this.cmdSend(chatId, me.id, rest, false));
      if (key === 'withdraw' || /^🏦/.test(text)) return void (await this.cmdSend(chatId, me.id, rest, true));
      if (key === 'swap' || /^⇄/.test(text)) return void (await this.cmdSwap(chatId, me.id, rest));
      if (key === 'request' || /^📩/.test(text)) return void (await this.cmdRequest(chatId, me.id, uname, rest));
      // free text: "1 USDT" → quote
      if (/^\d/.test(text) && /USDT|TRX|SOL|BNB/i.test(text) && !/T[A-Za-z1-9]{30,}/.test(text)) {
        return void (await this.cmdQuote(chatId, text));
      }
      await this.send(chatId, this.helpText(), { reply_markup: this.menu() });
    } catch (e) {
      this.log.warn((e as Error).message);
      await this.send(chatId, `No pude: ${(e as Error).message}`.slice(0, 400));
    }
    return 'handled';
  }

  async onCallback(cb: TgCb) {
    const chatId = String(cb.message?.chat.id ?? cb.from.id);
    const data = cb.data ?? '';
    await this.api('answerCallbackQuery', { callback_query_id: cb.id });
    const me = await this.user(chatId);
    if (!me) return;
    if (data.startsWith('go:send:')) {
      const raw = await this.redis.client.get(`tg-draft:${data.slice(8)}`);
      if (!raw) return void this.send(chatId, 'That send expired.');
      const d = JSON.parse(raw) as { accountId: string; asset: string; chain: string; toAddress: string; amount: string };
      const out = await this.withdrawals.create(me.id, d, `tg:${cb.id}`);
      await this.send(chatId, `Sent ${d.amount} ${d.asset} → <code>${d.toAddress}</code>\nStatus: <b>${out.status}</b>`);
      return;
    }
    if (data.startsWith('go:swap:')) {
      const quoteId = data.slice(8);
      try {
        const out = await this.conversions.execute(me.id, quoteId, `tg-swap:${cb.id}`);
        await this.send(chatId, `Swap listo · <b>${out.amountIn} ${out.fromAsset} → ${out.amountOut} ${out.toAsset}</b>`);
      } catch (e) {
        await this.send(chatId, `No pude swappear: ${(e as Error).message}`.slice(0, 300));
      }
      return;
    }
    if (data.startsWith('pay:')) return this.openPay(chatId, data.slice(4), me.id);
  }

  async onInline(iq: TgIq) {
    const q = iq.query.trim() || 'USDT';
    const prices = this.prices.prices();
    const results: Record<string, unknown>[] = [];
    for (const sym of ['USDT', 'TRX', 'SOL', 'BNB'] as const) {
      if (q && !sym.toLowerCase().includes(q.split(/\s+/)[0].toLowerCase()) && !/^\d/.test(q)) continue;
      const px = prices[sym] ?? '—';
      results.push({
        type: 'article',
        id: sym,
        title: `${sym} · $${px}`,
        description: 'Halley live mid · Kraken / OKX / Coinbase / CoinGecko',
        input_message_content: { message_text: `Halley ${sym}: $${px} USD (live)` },
      });
    }
    const pay = q.match(/^(\d+(?:\.\d+)?)\s*(USDT|TRX|SOL|BNB)/i);
    if (pay) {
      results.unshift({
        type: 'article',
        id: 'pay',
        title: `Request ${pay[1]} ${pay[2].toUpperCase()}`,
        description: 'Share a Halley pay link with another user or bot',
        input_message_content: {
          message_text: `Pay me ${pay[1]} ${pay[2].toUpperCase()} on Halley:\nhttps://t.me/${this.config.TELEGRAM_BOT_USERNAME.replace(/^@/, '')}?start=ask${pay[1]}${pay[2].toUpperCase()}`,
        },
      });
    }
    await this.api('answerInlineQuery', { inline_query_id: iq.id, results, cache_time: 5, is_personal: true });
  }

  private helpText() {
    return [
      '<b>Halley wallet bot</b>',
      '/balance — saldo',
      '/quote USDT — mid live (Kraken, OKX, Coinbase, CoinGecko)',
      `/send ${EX} T… — on-chain send (mín. ${EX})`,
      `/withdraw ${EX} tron T… — igual, retiro`,
      `/swap ${EX} SOL — conversión interna (confirmar acá)`,
      `/request ${EX} @user — pedirle a otro user o bot`,
      'Cards — https://wallet.hardallow.online/cards (Visa/MC, Apple Pay)',
      `En cualquier chat: <code>@halleywalletbot ${EX}</code> para cotizar o pedir a otro bot.`,
    ].join('\n');
  }

  private async welcome(chatId: string, handle: string) {
    await this.send(chatId, `Hola ${handle ? '<b>' + handle + '</b>' : ''}.\n` + this.helpText(), { reply_markup: this.menu() });
  }

  private async cmdBalance(chatId: string, userId: string) {
    const acc = await this.mainAccount(userId);
    if (!acc) return this.send(chatId, 'No account yet.');
    const rows = await this.accounts.balances(userId, acc.id);
    const lines = rows.filter((r) => Number(r.amount) > 0).map((r) => `• ${r.amount} ${r.asset}`);
    await this.send(chatId, `<b>${acc.name}</b> · ≈ $${acc.totalUsd}\n` + (lines.join('\n') || 'Empty'));
  }

  private async cmdQuote(chatId: string, rest: string) {
    const prices = this.prices.prices();
    const m = rest.toUpperCase().match(/(USDT|TRX|SOL|BNB|USD|EUR|ARS)/);
    const want = m?.[1];
    const share = { reply_markup: { inline_keyboard: [[{ text: 'Compartir cotización con otro bot', switch_inline_query: want || 'USDT' }]] } };
    if (want) {
      await this.send(chatId, `<b>${want}</b> · $${prices[want as AssetSymbol] ?? '—'} USD\nFuente: mediana Kraken / OKX / Coinbase / CoinGecko`, share);
      return;
    }
    const lines = ['USDT', 'TRX', 'SOL', 'BNB'].map((s) => `${s.padEnd(5)} $${prices[s as AssetSymbol] ?? '—'}`);
    await this.send(chatId, `<b>Live mids</b>\n<code>${lines.join('\n')}</code>\nKraken · OKX · Coinbase · CoinGecko`, share);
  }

  private parseSend(rest: string) {
    const m = rest.trim().match(/^(\d+(?:\.\d+)?)\s*(USDT|TRX|SOL|BNB)\s+(?:(tron|sol|bnb)\s+)?(@[A-Za-z0-9_]{3,}|T[A-Za-z1-9]{30,}|0x[a-fA-F0-9]{40})$/i);
    if (!m) return null;
    const amount = m[1];
    const asset = m[2].toUpperCase();
    const chain = (m[3] || CHAIN[asset] || 'tron').toLowerCase();
    const to = m[4];
    return { amount, asset, chain, to };
  }

  private async cmdSend(chatId: string, userId: string, rest: string, withdraw: boolean) {
    const p = this.parseSend(rest);
    if (!p) {
      await this.send(chatId, `Uso: /${withdraw ? 'withdraw' : 'send'} ${EX} TYourTronAddress\nO: /send ${EX} tron T…\nMínimo ${EX} (o el mínimo del asset).`);
      return;
    }
    if (p.to.startsWith('@')) {
      await this.cmdRequest(chatId, userId, '', `${p.amount} ${p.asset} ${p.to}`);
      return;
    }
    const acc = await this.mainAccount(userId);
    if (!acc) return;
    const body = { accountId: acc.id, asset: p.asset, chain: p.chain, toAddress: p.to, amount: p.amount };
    const preview = await this.withdrawals.preview(userId, body);
    const id = randomBytes(4).toString('hex');
    await this.redis.client.set(`tg-draft:${id}`, JSON.stringify(body), 'EX', 180);
    await this.send(chatId, `Confirmar ${withdraw ? 'retiro' : 'envío'} <b>${p.amount} ${p.asset}</b> → <code>${p.to}</code>\n${JSON.stringify(preview).slice(0, 200)}`, {
      reply_markup: { inline_keyboard: [[{ text: '✅ Confirmar', callback_data: `go:send:${id}` }]] },
    });
  }

  private async cmdSwap(chatId: string, userId: string, rest: string) {
    const m = rest.trim().match(/^(\d+(?:\.\d+)?)\s*(USDT|TRX|SOL|BNB)\s+(USDT|TRX|SOL|BNB)$/i);
    if (!m) {
      await this.send(chatId, `Uso: /swap ${EX} SOL`);
      return;
    }
    const acc = await this.mainAccount(userId);
    if (!acc) return;
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { kycTier: true } });
    const q = await this.prices.quote({
      userId, accountId: acc.id, tier: user.kycTier,
      fromAsset: m[2].toUpperCase() as AssetSymbol, toAsset: m[3].toUpperCase() as AssetSymbol, amountIn: m[1],
    });
    await this.send(
      chatId,
      `Quote ${m[1]} ${m[2].toUpperCase()} → <b>${q.amountOut.toFixed()} ${m[3].toUpperCase()}</b>\nRate ${q.rate.toFixed()}\nMids: Kraken · OKX · Coinbase · CoinGecko\nExpira en ~30s.`,
      { reply_markup: { inline_keyboard: [[{ text: '✅ Confirmar swap', callback_data: `go:swap:${q.id}` }]] } },
    );
  }

  private async cmdRequest(chatId: string, userId: string, fromUser: string, rest: string) {
    const m = rest.trim().match(/^(\d+(?:\.\d+)?)\s*(USDT|TRX|SOL|BNB)(?:\s+@([A-Za-z0-9_]{3,}))?/i);
    if (!m) {
      await this.send(chatId, `Uso: /request ${EX} @otroUserOBot\nDespués compartí el link. Otros bots pueden abrir el start=pay…`);
      return;
    }
    const id = 'pay' + randomBytes(5).toString('hex');
    const payload = { from: userId, fromChat: chatId, amount: m[1], asset: m[2].toUpperCase(), to: (m[3] ?? '').toLowerCase() };
    await this.redis.client.set(`tg-pay:${id}`, JSON.stringify(payload), 'EX', 86_400);
    const bot = this.config.TELEGRAM_BOT_USERNAME.replace(/^@/, '');
    const link = `https://t.me/${bot}?start=${id}`;
    await this.send(chatId, `Pedido <b>${m[1]} ${m[2].toUpperCase()}</b>${m[3] ? ' a @' + m[3] : ''}.\nCompartí esto con el user o el otro bot:\n${link}`, {
      reply_markup: {
        inline_keyboard: [[{ text: 'Compartir en otro chat / bot', switch_inline_query: `${m[1]} ${m[2].toUpperCase()}` }]],
      },
    });
    if (m[3]) {
      const other = await this.prisma.user.findUnique({ where: { telegramUsername: m[3].toLowerCase() } });
      if (other?.telegramChatId) {
        await this.send(other.telegramChatId, `@${fromUser || 'alguien'} te pide <b>${m[1]} ${m[2].toUpperCase()}</b> en Halley.`, {
          reply_markup: { inline_keyboard: [[{ text: 'Pagar', callback_data: `pay:${id}` }]] },
        });
      }
    }
  }

  private async openPay(chatId: string, id: string, userId?: string) {
    const raw = await this.redis.client.get(`tg-pay:${id}`);
    if (!raw) return this.send(chatId, 'Ese pedido expiró o no existe.');
    const p = JSON.parse(raw) as { amount: string; asset: string; fromChat: string };
    if (!userId) return this.send(chatId, `Vinculá Telegram en la wallet y volvé a abrir el link para pagar ${p.amount} ${p.asset}.`);
    await this.send(chatId, `Pedido: pagar <b>${p.amount} ${p.asset}</b>. Mandá on-chain con /send ${p.amount} ${p.asset} &lt;address&gt; o pedile la address de Receive.`);
  }
}
