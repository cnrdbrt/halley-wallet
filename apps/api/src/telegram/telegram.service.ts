import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { randomInt, randomUUID } from 'node:crypto';
import { CONFIG, type Config } from '../config';
import { safeEqual, sha256Hex } from '../common/crypto';
import { PrismaService } from '../infra/prisma.service';
import { RedisService } from '../infra/redis.service';
import { TelegramWalletBot } from './telegram.wallet';

const OTP_TTL = 5 * 60;
const LINK_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

type TgChat = { id: number; username?: string };
type TgUser = { id: number; username?: string; first_name?: string };
type TgUpdate = {
  message?: { chat: TgChat; from?: TgUser; text?: string };
  callback_query?: { id: string; data?: string; from: TgUser; message?: { chat: { id: number } } };
  inline_query?: { id: string; query: string; from: TgUser };
};

@Injectable()
export class TelegramService implements OnModuleInit {
  private readonly log = new Logger('Telegram');

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly wallet: TelegramWalletBot,
  ) {}

  get enabled() {
    return !!this.config.TELEGRAM_BOT_TOKEN;
  }

  get username() {
    return this.config.TELEGRAM_BOT_USERNAME.replace(/^@/, '');
  }

  deepLink(linkCode: string) {
    return `https://t.me/${this.username}?start=${linkCode.replace(/-/g, '')}`;
  }

  looksLikeLinkCode(raw: string) {
    const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
    return s.length === 7 && [...s].every((c) => LINK_ALPHABET.includes(c));
  }

  normalizeLinkCode(raw: string) {
    const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (s.length === 7 && [...s].every((c) => LINK_ALPHABET.includes(c))) return `${s.slice(0, 3)}-${s.slice(3)}`;
    return raw.trim();
  }

  async onModuleInit() {
    if (!this.enabled) return;
    const url = this.config.TELEGRAM_WEBHOOK_URL;
    if (!url) {
      this.log.warn('TELEGRAM_BOT_TOKEN set but TELEGRAM_WEBHOOK_URL empty — bot will not receive /start');
      return;
    }
    try {
      const me = await this.api('getMe', {});
      const name = (me as { username?: string }).username;
      if (name && name.toLowerCase() !== this.username.toLowerCase()) {
        this.log.warn(`token is @${name} but TELEGRAM_BOT_USERNAME=${this.username}`);
      }
      await this.api('setWebhook', {
        url,
        secret_token: this.config.TELEGRAM_WEBHOOK_SECRET,
        allowed_updates: ['message', 'callback_query', 'inline_query'],
        drop_pending_updates: false,
      });
      await this.api('setMyCommands', {
        commands: [
          { command: 'balance', description: 'Saldo' },
          { command: 'quote', description: 'Cotización live (Kraken / OKX / Coinbase / CoinGecko)' },
          { command: 'send', description: 'Enviar on-chain' },
          { command: 'withdraw', description: 'Retirar' },
          { command: 'swap', description: 'Convertir entre assets' },
          { command: 'request', description: 'Pedir a un user u otro bot' },
          { command: 'help', description: 'Menú' },
        ],
      });
      this.log.log(`Webhook set → ${url} (@${name ?? this.username})`);
    } catch (e) {
      this.log.error(`setWebhook failed: ${(e as Error).message}`);
    }
  }

  webhookSecretOk(header: string | undefined) {
    const expected = this.config.TELEGRAM_WEBHOOK_SECRET;
    if (!expected) return true;
    return !!header && safeEqual(header, expected);
  }

  async handleUpdate(update: TgUpdate) {
    try {
      if (update.inline_query) {
        await this.wallet.onInline(update.inline_query);
        return;
      }
      if (update.callback_query) {
        await this.wallet.onCallback(update.callback_query);
        return;
      }
      const msg = update.message;
      if (!msg?.text || !msg.chat) return;
      const chatId = String(msg.chat.id);
      if (!(await this.redis.allow(`rl:tgchat:${chatId}`, 20, 60))) {
        await this.send(chatId, 'Slow down — try again in a minute.');
        return;
      }
      const text = msg.text.trim();
      const start = text.match(/^\/start(?:@\w+)?(?:\s+(.+))?$/i);
      const payload = start ? (start[1] ?? '').trim() : '';
      const maybeCode = payload || text;
      if (this.looksLikeLinkCode(maybeCode) && !maybeCode.toLowerCase().startsWith('pay')) {
        const username = (msg.from?.username ?? msg.chat.username ?? '').toLowerCase() || `id${chatId}`;
        await this.bindLinkAndDm(this.normalizeLinkCode(maybeCode), chatId, username);
        return;
      }
      const handled = await this.wallet.onMessage(msg);
      if (handled === 'handled') return;
      if (start && !payload) {
        await this.send(chatId, `Open Halley and tap “Open @${this.username}”, or paste the link code here.`);
      }
    } catch (e) {
      this.log.warn((e as Error).message);
    }
  }

  async bindLinkAndDm(linkCode: string, chatId: string, username: string) {
    const link = await this.prisma.telegramLink.findUnique({ where: { code: linkCode } });
    if (!link || link.expiresAt < new Date()) {
      await this.send(chatId, 'Ese enlace expiró. Volvé a Halley y empezá de nuevo.');
      return;
    }
    const uname = username.replace(/^@/, '').toLowerCase();
    const confirmToken = randomUUID();
    await this.prisma.telegramLink.update({
      where: { code: linkCode },
      data: { chatId, username: uname, confirmToken, confirmedAt: new Date() },
    });
    if (link.userId) {
      await this.prisma.user.update({
        where: { id: link.userId },
        data: { telegramChatId: chatId, telegramUsername: uname },
      }).catch(() => undefined);
    }
    // OTP kept as fallback; the web app prefers confirmToken polling (PumaPay-style).
    const code = await this.issueOtp(`link:${linkCode}`);
    const action =
      link.purpose === 'LOGIN' ? 'iniciar sesión' : link.purpose === 'LINK_2FA' ? 'activar 2FA' : 'crear tu cuenta';
    await this.send(
      chatId,
      `✅ Listo — ya podés ${action} en Halley.\n\nVolvé a la app: se completa sola.\n\nCódigo de respaldo: <code>${code}</code> (5 min).`,
    );
  }

  async issueOtp(key: string) {
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.redis.client.set(`tg-otp:${key}`, sha256Hex(code), 'EX', OTP_TTL);
    return code;
  }

  async checkOtp(key: string, code: string) {
    const stored = await this.redis.client.get(`tg-otp:${key}`);
    if (!stored) return false;
    const ok = safeEqual(stored, sha256Hex(code));
    if (ok) await this.redis.client.del(`tg-otp:${key}`);
    return ok;
  }

  async sendLoginCode(chatId: string, challengeId: string) {
    const code = await this.issueOtp(`login:${challengeId}`);
    await this.send(chatId, `Your Halley login code is ${code}\n\nIt expires in 5 minutes.`);
  }

  async sendTwofaCode(chatId: string, challengeId: string) {
    const code = await this.issueOtp(`twofa:${challengeId}`);
    await this.send(chatId, `Your Halley confirmation code is ${code}\n\nIt expires in 5 minutes.`);
  }

  async send(chatId: string, text: string) {
    if (!this.enabled) return;
    await this.api('sendMessage', { chat_id: chatId, text });
  }

  private async api(method: string, body: Record<string, unknown>) {
    const token = this.config.TELEGRAM_BOT_TOKEN;
    if (!token) throw new Error('telegram bot token missing');
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as { ok: boolean; result?: unknown; description?: string };
    if (!json.ok) throw new Error(json.description ?? method);
    return json.result;
  }
}
