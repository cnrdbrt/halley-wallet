// Vita orchestrator microservice. The REST API is a thin surface over this class.
// Vita Wallet Business moves the company's pesos (link, exchange, bank send).
// The Web3 port moves real USDT. The ledger inside this process is the user's balance.
import { D, type Decimal } from './money';
import {
  Ledger, LedgerError, accreditPostings, availableBalance, ledgerAccount, payoutReleasePostings,
  payoutReservePostings, payoutSettlePostings, swapArsToUsdtPostings, swapUsdtToArsPostings,
  tokenizePostings, userHistory, type Journal, type UserHistoryLine,
} from './ledger';

export type FlowName =
  | 'payin'
  | 'deposit'
  | 'swap_fiat_to_crypto'
  | 'swap_crypto_to_fiat'
  | 'usdt_receive'
  | 'payout_crypto'
  | 'payout_pesos';

export type OpStatus =
  | 'link_open'
  | 'awaiting_funds'
  | 'pendiente'
  | 'acreditado'
  | 'reserved'
  | 'settled'
  | 'rejected';

export interface Operation {
  id: string;
  flow: FlowName;
  userId: string;
  asset: 'ARS' | 'USDT';
  amount: string;
  status: OpStatus;
  externalId?: string;
  url?: string;
  publicCode?: string;
  identifier?: string;
  address?: string;
  network?: string;
  cuit?: string;
  reference?: string;
  txid?: string;
  journalId?: string;
}

export interface VitaPayinLink {
  id: string;
  url: string;
  publicCode: string;
  expiresAt: string;
}

export interface VitaExchange {
  order: string;
  amountSent: string;
  amountReceived: string;
  /** Retained in USDT. Already inside Vita's rate, plus any extra the house keeps. */
  spread: string;
  rate: string;
}

export interface VitaBankSend {
  id: string;
  status: 'started' | 'completed' | 'denied';
}

/** What Vita Wallet Business actually does for the company account. No per-user ledger. */
export interface VitaBusinessPort {
  createPesoLink(input: { amount: string; issue: string }): Promise<VitaPayinLink>;
  exchange(input: { from: 'ARS' | 'USDT'; to: 'ARS' | 'USDT'; amount: string; order: string }): Promise<VitaExchange>;
  sendPesos(input: { amount: string; cbu: string; cuit: string; holder: string; order: string }): Promise<VitaBankSend>;
}

/** Own Web3. Not Vita's crypto deposit or crypto payout. */
export interface Web3Port {
  assign(userId: string, identifier: string): Promise<{ address: string; network: 'TRC20' }>;
  balance(): Promise<string>;
  credit(amount: string): Promise<void>;
  send(input: { to: string; amount: string }): Promise<{ txid: string; confirmed: boolean }>;
}

export class OrchestratorError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

const fail = (code: string, message: string): never => {
  throw new OrchestratorError(code, message);
};

export interface OrchestratorSnapshot {
  journals: Journal[];
  ops: Operation[];
}

export interface MspDeps {
  ledger?: Ledger;
  vita: VitaBusinessPort;
  web3: Web3Port;
  id?: () => string;
  now?: () => number;
  /** Restore a previous book. Used by the browser demo so a reload keeps pending operations. */
  snapshot?: OrchestratorSnapshot;
}

/**
 * One process, two jobs: talk to Vita Wallet Business and to the house Web3,
 * and write the user's ledger only when the flow says so.
 */
export class VitaOrchestrator {
  readonly ledger: Ledger;
  private readonly vita: VitaBusinessPort;
  private readonly web3: Web3Port;
  private readonly id: () => string;
  private readonly now: () => number;
  private readonly ops = new Map<string, Operation>();

  constructor(deps: MspDeps) {
    this.ledger = deps.ledger ?? new Ledger(deps.snapshot ? { journals: deps.snapshot.journals } : undefined);
    this.vita = deps.vita;
    this.web3 = deps.web3;
    this.id = deps.id ?? (() => crypto.randomUUID());
    this.now = deps.now ?? (() => Date.now());
    for (const op of deps.snapshot?.ops ?? []) this.ops.set(op.id, op);
  }

  dump(): OrchestratorSnapshot {
    return { journals: [...this.ledger.entries()], ops: [...this.ops.values()] };
  }

  /** The Web3 adapter starts empty. After a reload, put back the USDT the ledger says is still on chain. */
  async restoreWeb3(): Promise<void> {
    const held = this.ledger.balanceOf(ledgerAccount.custodyHot('web3', 'USDT'));
    if (held.isNegative()) await this.web3.credit(held.neg().toFixed());
  }

  get(id: string): Operation {
    return this.ops.get(id) ?? fail('NOT_FOUND', 'Operación inexistente');
  }

  /** Newest first. Pass a userId to hide everyone else's operations. */
  list(userId?: string): Operation[] {
    const all = [...this.ops.values()].reverse();
    return userId ? all.filter((op) => op.userId === userId) : all;
  }

  balances(userId: string): { ARS: string; USDT: string } {
    return {
      ARS: this.safeAvailable(userId, 'ARS'),
      USDT: this.safeAvailable(userId, 'USDT'),
    };
  }

  history(userId: string): UserHistoryLine[] {
    return userHistory(this.ledger, userId);
  }

  pool(asset: 'ARS' | 'USDT'): string {
    return this.ledger.balanceOf(ledgerAccount.suspense(asset)).toFixed();
  }

  /** House inventory so the pool can pay USDT or pesos before users have funded that side. */
  async fundPool(asset: 'ARS' | 'USDT', amount: string, rail: 'fiat' | 'web3'): Promise<Journal> {
    this.positive(amount);
    const journal = this.post('ORCH_TOKENIZE', tokenizePostings(asset, amount, rail), `fund:${asset}:${amount}:${this.id()}`, 'Inventario de la recaudadora');
    if (rail === 'web3') await this.web3.credit(amount);
    return journal;
  }

  // --- 1. Pay-in de terceros ------------------------------------------------

  async openPayin(input: { userId: string; amount: string; issue?: string }): Promise<Operation> {
    this.positive(input.amount);
    const link = await this.vita.createPesoLink({ amount: input.amount, issue: input.issue ?? input.userId });
    // The order exists at Vita from this moment. Halley does not tokenize until the paid webhook.
    return this.save({
      id: this.id(), flow: 'payin', userId: input.userId, asset: 'ARS', amount: input.amount,
      status: 'link_open', externalId: link.id, url: link.url, publicCode: link.publicCode,
    });
  }

  /** Vita webhook: the client paid. Tokens land in the pool, unbound, pending an operator. */
  payinReceived(id: string, amount?: string): Operation {
    const op = this.expect(id, 'payin', 'link_open');
    const received = amount ?? op.amount;
    if (!D(received).eq(op.amount)) fail('AMOUNT_MISMATCH', 'El monto pagado no es el del link');
    this.tokenize(op, received, 'fiat');
    op.status = 'pendiente';
    return op;
  }

  // --- 2. Depósito del mismo titular ----------------------------------------

  openDeposit(input: { userId: string; amount: string; cuit: string; reference?: string }): Operation {
    this.positive(input.amount);
    if (!/^\d{11}$/.test(input.cuit)) fail('INVALID_CUIT', 'El depósito lo tiene que hacer el titular, con su CUIT');
    return this.save({
      id: this.id(), flow: 'deposit', userId: input.userId, asset: 'ARS', amount: input.amount,
      status: 'awaiting_funds', cuit: input.cuit, reference: input.reference ?? `HAL-${input.userId.slice(0, 8)}`,
    });
  }

  depositReceived(id: string, input: { amount: string; cuit: string }): Operation {
    const op = this.expect(id, 'deposit', 'awaiting_funds');
    if (input.cuit !== op.cuit) fail('NOT_TITULAR', 'Quien transfirió no es el titular. Eso es un cobro, no un depósito');
    if (!D(input.amount).eq(op.amount)) fail('AMOUNT_MISMATCH', 'El monto recibido no es el declarado');
    this.tokenize(op, input.amount, 'fiat');
    op.status = 'pendiente';
    return op;
  }

  // --- Acreditación manual, compartida por los tres ingresos ----------------

  accredit(id: string, operatorId: string): Operation {
    if (!operatorId.trim()) fail('OPERATOR_REQUIRED', 'La acreditación la hace un operador');
    const op = this.get(id);
    if (op.status !== 'pendiente') fail('NOT_PENDING', 'Solo se acredita una operación pendiente');
    const pool = this.ledger.balanceOf(ledgerAccount.suspense(op.asset));
    if (pool.lt(op.amount)) fail('POOL_SHORT', 'El pool no tiene ese monto sin asignar');
    const journal = this.post(
      'ORCH_ACCREDIT',
      accreditPostings(op.userId, op.asset, op.amount),
      `accredit:${op.id}`,
      `Operador ${operatorId} acreditó ${op.flow}`,
    );
    op.status = 'acreditado';
    op.journalId = journal.id;
    return op;
  }

  // --- 3 y 4. Swaps ----------------------------------------------------------

  async swap(input: { userId: string; from: 'ARS' | 'USDT'; to: 'ARS' | 'USDT'; amount: string }): Promise<Operation> {
    if (input.from === input.to) fail('SAME_ASSET', 'El swap cambia de denominación');
    this.positive(input.amount);
    this.assertAvailable(input.userId, input.from, input.amount);
    const flow: FlowName = input.from === 'ARS' ? 'swap_fiat_to_crypto' : 'swap_crypto_to_fiat';
    const order = this.id();
    const quote = await this.vita.exchange({ from: input.from, to: input.to, amount: input.amount, order });
    const postings = input.from === 'ARS'
      ? swapArsToUsdtPostings(input.userId, quote.amountSent, quote.amountReceived, quote.spread)
      : swapUsdtToArsPostings(input.userId, quote.amountSent, quote.amountReceived, quote.spread);
    this.assertPoolCovers(postings);
    const journal = this.post('ORCH_SWAP', postings, `swap:${order}`, `Vita exchange ${quote.rate}`);
    return this.save({
      id: order, flow, userId: input.userId, asset: input.to, amount: quote.amountReceived,
      status: 'acreditado', externalId: quote.order, journalId: journal.id,
    });
  }

  // --- 5. Recepción de USDT, Web3 propia ------------------------------------

  async openUsdtReceive(userId: string): Promise<Operation> {
    const identifier = `usdt_${userId.slice(0, 8)}_${this.id().slice(0, 8)}`;
    const assigned = await this.web3.assign(userId, identifier);
    return this.save({
      id: this.id(), flow: 'usdt_receive', userId, asset: 'USDT', amount: '0',
      status: 'awaiting_funds', identifier, address: assigned.address, network: assigned.network,
    });
  }

  /** Vital Wallet saw a confirmed on-chain transfer to that identifier. */
  async usdtInbound(input: { identifier: string; amount: string; txid: string }): Promise<Operation> {
    this.positive(input.amount);
    const op = [...this.ops.values()].find((o) => o.identifier === input.identifier && o.flow === 'usdt_receive');
    if (op === undefined) throw new OrchestratorError('NOT_FOUND', 'Ese identificador no está asignado a un usuario');
    if (op.status === 'pendiente' || op.status === 'acreditado') fail('ALREADY_USED', 'Esa recepción ya fue tokenizada');
    op.amount = input.amount;
    op.txid = input.txid;
    await this.web3.credit(input.amount);
    this.tokenize(op, input.amount, 'web3');
    op.status = 'pendiente';
    return op;
  }

  // --- 6 y 7. Payouts --------------------------------------------------------

  async payoutCrypto(input: { userId: string; amount: string; address: string }): Promise<Operation> {
    this.positive(input.amount);
    if (!input.address.startsWith('T') || input.address.length < 30) fail('INVALID_ADDRESS', 'La dirección de USDT tiene que ser TRC20');
    this.assertHistoryCovers(input.userId, 'USDT', input.amount);
    const onChain = D(await this.web3.balance());
    if (onChain.lt(input.amount)) fail('WEB3_SHORT', 'La billetera Web3 no tiene ese USDT');
    const op = this.save({
      id: this.id(), flow: 'payout_crypto', userId: input.userId, asset: 'USDT', amount: input.amount,
      status: 'reserved', address: input.address, network: 'TRC20',
    });
    this.post('ORCH_PAYOUT_RESERVE', payoutReservePostings(input.userId, 'USDT', input.amount), `reserve:${op.id}`, 'Reserva payout USDT');
    const sent = await this.web3.send({ to: input.address, amount: input.amount });
    if (!sent.confirmed) {
      this.post('ORCH_PAYOUT_RELEASE', payoutReleasePostings(input.userId, 'USDT', input.amount), `release:${op.id}`, 'La red no confirmó');
      op.status = 'rejected';
      return op;
    }
    const journal = this.post('ORCH_PAYOUT_SETTLE', payoutSettlePostings(input.userId, 'USDT', input.amount, 'web3'), `settle:${op.id}`, sent.txid);
    op.status = 'settled';
    op.txid = sent.txid;
    op.journalId = journal.id;
    return op;
  }

  async payoutPesos(input: { userId: string; amount: string; cbu: string; cuit: string; holder: string }): Promise<Operation> {
    this.positive(input.amount);
    if (!/^\d{22}$/.test(input.cbu)) fail('INVALID_CBU', 'El payout en pesos sale a un CBU o CVU de 22 dígitos');
    this.assertHistoryCovers(input.userId, 'ARS', input.amount);
    const op = this.save({
      id: this.id(), flow: 'payout_pesos', userId: input.userId, asset: 'ARS', amount: input.amount,
      status: 'reserved', cuit: input.cuit,
    });
    this.post('ORCH_PAYOUT_RESERVE', payoutReservePostings(input.userId, 'ARS', input.amount), `reserve:${op.id}`, 'Reserva payout pesos');
    const sent = await this.vita.sendPesos({ amount: input.amount, cbu: input.cbu, cuit: input.cuit, holder: input.holder, order: op.id });
    op.externalId = sent.id;
    if (sent.status === 'denied') {
      this.post('ORCH_PAYOUT_RELEASE', payoutReleasePostings(input.userId, 'ARS', input.amount), `release:${op.id}`, 'Vita rechazó el envío');
      op.status = 'rejected';
      return op;
    }
    if (sent.status === 'started') return op;
    const journal = this.post('ORCH_PAYOUT_SETTLE', payoutSettlePostings(input.userId, 'ARS', input.amount, 'fiat'), `settle:${op.id}`, sent.id);
    op.status = 'settled';
    op.journalId = journal.id;
    return op;
  }

  /** Webhook when a bank send that stayed `started` reaches a final status. */
  finishPesos(id: string, status: 'completed' | 'denied'): Operation {
    const op = this.expect(id, 'payout_pesos', 'reserved');
    if (status === 'denied') {
      this.post('ORCH_PAYOUT_RELEASE', payoutReleasePostings(op.userId, 'ARS', op.amount), `release:${op.id}`, 'Vita denegó el envío');
      op.status = 'rejected';
      return op;
    }
    const journal = this.post('ORCH_PAYOUT_SETTLE', payoutSettlePostings(op.userId, 'ARS', op.amount, 'fiat'), `settle:${op.id}`, op.externalId);
    op.status = 'settled';
    op.journalId = journal.id;
    return op;
  }

  private tokenize(op: Operation, amount: string, rail: 'fiat' | 'web3') {
    const journal = this.post('ORCH_TOKENIZE', tokenizePostings(op.asset, amount, rail), `tokenize:${op.id}`, op.flow);
    op.journalId = journal.id;
    op.amount = amount;
  }

  private assertAvailable(userId: string, asset: 'ARS' | 'USDT', amount: string) {
    let available: Decimal;
    try {
      available = availableBalance(this.ledger, userId, asset);
    } catch (e) {
      if (e instanceof LedgerError) fail('UNEXPLAINED', e.message);
      throw e;
    }
    if (available.lt(amount)) fail('INSUFFICIENT', `No hay ${asset} disponible`);
  }

  private assertHistoryCovers(userId: string, asset: 'ARS' | 'USDT', amount: string) {
    this.assertAvailable(userId, asset, amount);
    const lines = userHistory(this.ledger, userId).filter((l) => l.asset === asset);
    if (!lines.length) fail('UNEXPLAINED', `No hay historial de ${asset} para ese usuario`);
  }

  private assertPoolCovers(postings: { account: string; amount: string }[]) {
    for (const p of postings) {
      if (!p.account.startsWith('SUSPENSE:') || !D(p.amount).isNegative()) continue;
      const have = this.ledger.balanceOf(p.account);
      if (have.lt(D(p.amount).neg())) fail('POOL_SHORT', 'El pool no tiene la denominación que el swap entrega');
    }
  }

  private positive(amount: string) {
    if (!D(amount).gt(0)) fail('INVALID_AMOUNT', 'El monto tiene que ser mayor a cero');
  }

  private expect(id: string, flow: FlowName, status: OpStatus): Operation {
    const op = this.get(id);
    if (op.flow !== flow || op.status !== status) fail('BAD_STATE', `La operación está en ${op.status}, no se puede avanzar`);
    return op;
  }

  private save(op: Operation): Operation {
    this.ops.set(op.id, op);
    return op;
  }

  private post(type: Journal['type'], postings: Journal['postings'], idempotencyKey: string, note?: string): Journal {
    return this.ledger.post({
      id: this.id(), type, postings, actor: 'orchestrator', idempotencyKey, note, createdAt: this.now(),
    });
  }

  private safeAvailable(userId: string, asset: 'ARS' | 'USDT'): string {
    try {
      return availableBalance(this.ledger, userId, asset).toFixed();
    } catch {
      return this.ledger.userBalance(userId, asset).toFixed();
    }
  }
}

/** In-process Vita. Used when the business credentials are not configured, and in tests. */
export class MemoryVitaBusiness implements VitaBusinessPort {
  readonly links: VitaPayinLink[] = [];
  readonly sends: { id: string; amount: string; status: VitaBankSend['status'] }[] = [];

  async createPesoLink(input: { amount: string; issue: string }): Promise<VitaPayinLink> {
    const link = {
      id: `po_${this.links.length + 1}`,
      url: `https://app.vitawallet.io/s/${input.issue}`,
      publicCode: `code_${this.links.length + 1}`,
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    };
    this.links.push(link);
    return link;
  }

  async exchange(input: { from: 'ARS' | 'USDT'; to: 'ARS' | 'USDT'; amount: string; order: string }): Promise<VitaExchange> {
    const amount = D(input.amount);
    if (input.from === 'ARS' && input.to === 'USDT') {
      const spread = amount.mul('0.00001');
      const net = amount.mul('0.0007');
      return { order: input.order, amountSent: amount.toFixed(), amountReceived: net.toFixed(), spread: spread.toFixed(), rate: '0.0007' };
    }
    if (input.from === 'USDT' && input.to === 'ARS') {
      const spread = amount.div(71);
      const netUsdt = amount.minus(spread);
      const pesos = netUsdt.mul(100000).div(70);
      return { order: input.order, amountSent: amount.toFixed(), amountReceived: pesos.toFixed(), spread: spread.toFixed(), rate: '1408.45' };
    }
    throw new OrchestratorError('UNSUPPORTED', 'Vita no cambia fiat contra fiat');
  }

  async sendPesos(input: { amount: string; order: string }): Promise<VitaBankSend> {
    const row = { id: `wd_${this.sends.length + 1}`, amount: input.amount, status: 'completed' as const };
    this.sends.push(row);
    return row;
  }
}

/** In-process Web3. Assigns one TRC20 address per identifier and keeps a single house balance. */
export class MemoryWeb3 implements Web3Port {
  private usdt = D(0);
  private readonly addresses = new Map<string, string>();

  async assign(_userId: string, identifier: string): Promise<{ address: string; network: 'TRC20' }> {
    const existing = this.addresses.get(identifier);
    if (existing) return { address: existing, network: 'TRC20' };
    const address = `T${identifier.replace(/[^A-Za-z0-9]/g, '').padEnd(33, 'x').slice(0, 33)}`;
    this.addresses.set(identifier, address);
    return { address, network: 'TRC20' };
  }

  async balance(): Promise<string> {
    return this.usdt.toFixed();
  }

  async credit(amount: string): Promise<void> {
    this.usdt = this.usdt.plus(amount);
  }

  async send(input: { amount: string }): Promise<{ txid: string; confirmed: boolean }> {
    if (this.usdt.lt(input.amount)) return { txid: '', confirmed: false };
    this.usdt = this.usdt.minus(input.amount);
    return { txid: `tx_${this.usdt.toFixed()}`, confirmed: true };
  }
}
