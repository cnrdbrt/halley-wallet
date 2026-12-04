/** Single catalog — MCP JSON-RPC, GET /mcp, and the docs page all read this. */
export const MCP_TOOLS = [
  { name: 'health', category: 'meta', description: 'API liveness and network mode (mainnet / testnet / mock).', inputSchema: { type: 'object', properties: {} } },
  { name: 'whoami', category: 'account', description: 'Authenticated user: handle, telegram, KYC tier.', inputSchema: { type: 'object', properties: {} } },
  { name: 'list_accounts', category: 'account', description: 'Custodial accounts and USD totals.', inputSchema: { type: 'object', properties: {} } },
  {
    name: 'get_balances', category: 'account', description: 'Balances for one account.',
    inputSchema: { type: 'object', properties: { accountId: { type: 'string' } }, required: ['accountId'] },
  },
  {
    name: 'get_deposit_address', category: 'money', description: 'Receive address for an asset on a chain. Tell the human to send here.',
    inputSchema: {
      type: 'object',
      properties: { accountId: { type: 'string' }, asset: { type: 'string' }, chain: { type: 'string' } },
      required: ['accountId', 'asset', 'chain'],
    },
  },
  {
    name: 'list_activity', category: 'account', description: 'Recent activity on an account.',
    inputSchema: { type: 'object', properties: { accountId: { type: 'string' } }, required: ['accountId'] },
  },
  { name: 'get_prices', category: 'market', description: 'Live USD mids from Kraken / OKX / Coinbase / CoinGecko.', inputSchema: { type: 'object', properties: {} } },
  {
    name: 'quote', category: 'market',
    description: 'Lock a conversion quote (30s) between two assets using Halley spread rules.',
    inputSchema: {
      type: 'object',
      properties: {
        accountId: { type: 'string' }, fromAsset: { type: 'string' }, toAsset: { type: 'string' }, amountIn: { type: 'string' },
      },
      required: ['accountId', 'fromAsset', 'toAsset', 'amountIn'],
    },
  },
  {
    name: 'swap', category: 'money',
    description: 'Execute a locked quoteId (instant conversion on the ledger).',
    inputSchema: { type: 'object', properties: { quoteId: { type: 'string' }, confirm: { type: 'boolean' } }, required: ['quoteId', 'confirm'] },
  },
  {
    name: 'preview_send', category: 'money', description: 'Preview an on-chain withdrawal without sending.',
    inputSchema: {
      type: 'object',
      properties: {
        accountId: { type: 'string' }, asset: { type: 'string' }, chain: { type: 'string' },
        toAddress: { type: 'string' }, amount: { type: 'string' },
      },
      required: ['accountId', 'asset', 'chain', 'toAddress', 'amount'],
    },
  },
  {
    name: 'send', category: 'money',
    description: 'Create an on-chain send / withdraw (may wait for operator approval on mainnet).',
    inputSchema: {
      type: 'object',
      properties: {
        accountId: { type: 'string' }, asset: { type: 'string' }, chain: { type: 'string' },
        toAddress: { type: 'string' }, amount: { type: 'string' }, confirm: { type: 'boolean' },
      },
      required: ['accountId', 'asset', 'chain', 'toAddress', 'amount', 'confirm'],
    },
  },
  {
    name: 'request_pay', category: 'bots',
    description: 'Create a payment request another user or bot can open via t.me/halleywalletbot?start=pay_<id>.',
    inputSchema: {
      type: 'object',
      properties: { amount: { type: 'string' }, asset: { type: 'string' }, toUsername: { type: 'string' } },
      required: ['amount', 'asset'],
    },
  },
  { name: 'list_cards', category: 'cards', description: 'List Halley cards on an account (Cryptocardium riel).', inputSchema: { type: 'object', properties: { accountId: { type: 'string' } }, required: ['accountId'] } },
  {
    name: 'issue_card', category: 'cards',
    description: 'Issue a virtual/physical card. Charges USDT (virtual $2 + load + 2% rail). confirm=true required. Default BIN 489517 (Apple/Google Pay).',
    inputSchema: {
      type: 'object',
      properties: {
        accountId: { type: 'string' }, bin: { type: 'string' }, type: { type: 'string' }, loadUsd: { type: 'string' }, confirm: { type: 'boolean' },
      },
      required: ['accountId', 'confirm'],
    },
  },
  {
    name: 'load_card', category: 'cards', description: 'Load USD onto a card from Halley USDT (2% rail fee). confirm=true.',
    inputSchema: { type: 'object', properties: { cardId: { type: 'string' }, amountUsd: { type: 'string' }, confirm: { type: 'boolean' } }, required: ['cardId', 'amountUsd', 'confirm'] },
  },
  {
    name: 'freeze_card', category: 'cards', description: 'Freeze or unfreeze a card.',
    inputSchema: { type: 'object', properties: { cardId: { type: 'string' }, frozen: { type: 'boolean' } }, required: ['cardId', 'frozen'] },
  },
  {
    name: 'reveal_pan', category: 'cards', description: 'Reveal PAN+CVV once (not stored). Rate-limited. Sensitive.',
    inputSchema: { type: 'object', properties: { cardId: { type: 'string' } }, required: ['cardId'] },
  },
] as const;

export type McpToolName = (typeof MCP_TOOLS)[number]['name'];
