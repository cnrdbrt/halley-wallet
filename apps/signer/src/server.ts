// Tiny HTTP surface: /health, /derive, /sign/{tron,evm,solana}. JSON in, JSON out, bearer auth,
// 32 KB body cap. Errors never include key material; request bodies are never logged.
import { timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { z } from 'zod';
import type { ChainId, KeyRole, NetworkInfo } from '@halley/shared';
import { evmTxSchema, signEvm } from './evm';
import type { KeyRing } from './keys';
import { PolicyError, intentSchema, type Intent, type Policy } from './policy';
import { signSolana, solanaTxSchema } from './solana';
import { signTron, tronTxSchema } from './tron';

const deriveSchema = z.object({
  chain: z.enum(['tron', 'sol', 'bnb']),
  role: z.enum(['hot', 'deposit', 'outbound']),
  index: z.number().int().min(0).max(2_000_000_000),
});

export interface SignerDeps {
  token: string;
  keys: KeyRing;
  policy: Policy;
  networks: Record<ChainId, NetworkInfo>;
  mode: string;
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > 32_768) throw new PolicyError('TOO_LARGE', 'Request too large');
    chunks.push(chunk as Buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
};

export function createSignerServer(deps: SignerDeps): Server {
  const expected = Buffer.from(deps.token);
  const authed = (req: IncomingMessage) => {
    const got = Buffer.from((req.headers.authorization ?? '').replace(/^Bearer /, ''));
    return got.length === expected.length && timingSafeEqual(got, expected);
  };

  /** Policy check, then chain-specific verification + signature, then the journal entry. */
  async function sign(chain: ChainId, body: unknown) {
    const { intent: rawIntent, tx } = z.object({ intent: intentSchema, tx: z.unknown() }).parse(body);
    const intent = rawIntent as Intent;
    if (intent.chain !== chain) throw new PolicyError('TX_MISMATCH', 'Intent is for a different chain');
    const { fromAddress, toAddress } = deps.policy.check(intent);
    const key = deps.keys.derive(chain, intent.from.role as KeyRole, intent.from.index);
    const net = deps.networks[chain];
    let out: object;
    if (chain === 'bnb') out = await signEvm(net, key.privateKey, intent, toAddress, evmTxSchema.parse(tx));
    else if (chain === 'tron') out = signTron(net, key.privateKey, intent, fromAddress, toAddress, tronTxSchema.parse(tx));
    else out = signSolana(net, key.privateKey, intent, fromAddress, toAddress, deps.keys.derive('sol', 'hot', 0).address, solanaTxSchema.parse(tx).message);
    deps.policy.record(intent, fromAddress, toAddress);
    return { ...out, fromAddress, toAddress };
  }

  return createServer(async (req, res) => {
    try {
      const path = (req.url ?? '').split('?')[0];
      if (req.method === 'GET' && path === '/health') return send(res, 200, { ok: true, mode: deps.mode });
      if (!authed(req)) return send(res, 401, { error: { code: 'UNAUTHENTICATED', message: 'Bad signer token' } });
      if (req.method !== 'POST') return send(res, 405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'POST only' } });
      const body = await readJson(req);

      if (path === '/derive') {
        const q = deriveSchema.parse(body);
        const k = deps.keys.derive(q.chain, q.role, q.index);
        return send(res, 200, { address: k.address, path: k.path });
      }
      if (path === '/sign/tron') return send(res, 200, await sign('tron', body));
      if (path === '/sign/evm') return send(res, 200, await sign('bnb', body));
      if (path === '/sign/solana') return send(res, 200, await sign('sol', body));
      return send(res, 404, { error: { code: 'NOT_FOUND', message: 'Unknown route' } });
    } catch (e) {
      if (e instanceof PolicyError) return send(res, 422, { error: { code: e.code, message: e.message } });
      if (e instanceof z.ZodError || e instanceof SyntaxError) return send(res, 400, { error: { code: 'INVALID_REQUEST', message: 'Malformed request' } });
      console.error('[signer] internal error:', e instanceof Error ? e.message : 'unknown');
      return send(res, 500, { error: { code: 'INTERNAL', message: 'Signer error' } });
    }
  });
}
