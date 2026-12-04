import type { HalleyApi } from './api';
import { createHttpApi } from './http';
import { memoryStore, type KeyValueStore } from './mock/db';

export * from './api';

function browserStore(): KeyValueStore {
  try {
    window.localStorage.getItem('halley.probe');
    return window.localStorage;
  } catch {
    return memoryStore(); // storage blocked: demo still works for this tab
  }
}

const mode = import.meta.env.VITE_API_MODE ?? 'mock';

// Loaded on demand so builds that talk to the real API don't ship the in-browser backend.
const mock =
  mode === 'mock'
    ? (await import('./mock/server')).createMockApi({ store: browserStore(), latency: 120, autoTick: true })
    : null;

export const api: HalleyApi = mock ?? createHttpApi(import.meta.env.VITE_API_URL ?? '/api');
export const isMock = api.mode === 'mock';

/** Wipe the in-browser demo backend. No-op against a real API. */
export function resetDemoData() {
  mock?.dev.reset();
}

if (mock && import.meta.env.DEV) {
  // Dev console helper: __halley.simulateDeposit(accountId, 'USDT', 'tron', '25')
  (window as unknown as { __halley: unknown }).__halley = mock.dev;
}

export const newIdempotencyKey = () => globalThis.crypto.randomUUID();
