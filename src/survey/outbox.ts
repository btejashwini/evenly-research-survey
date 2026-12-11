// Durable on-device queue of responses that have been submitted but not yet confirmed.
//
// A response goes in BEFORE the first network attempt, so closing the tab, losing signal or a
// crash cannot lose it. It is removed only after the server confirms it. The queue is never shown
// in the UI, and its contents are purged on success.

import type { ResponsePayload } from './payload';

export const OUTBOX_KEY = 'evenly.outbox.v1';
export const PENDING_MAX_AGE_MS = 30 * 24 * 3600 * 1000;
export const REJECTED_MAX_AGE_MS = 7 * 24 * 3600 * 1000;
export const OUTBOX_CAPACITY = 50;

export interface KeyValueStore {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export interface OutboxItem {
  payload: ResponsePayload;
  state: 'pending' | 'rejected';
  attempts: number;
  createdAt: number;
  lastAttemptAt?: number;
  lastError?: string;
}

export interface Outbox {
  /** Idempotent: re-adding the same response_id keeps the existing item. Returns false if it could not be stored. */
  add(payload: ResponsePayload): boolean;
  update(responseId: string, patch: Partial<Pick<OutboxItem, 'state' | 'attempts' | 'lastAttemptAt' | 'lastError'>>): void;
  remove(responseId: string): void;
  has(responseId: string): boolean;
  list(): OutboxItem[];
  pending(mode: 'test' | 'live'): OutboxItem[];
  purge(): void;
}

function valid(x: unknown): x is OutboxItem {
  const i = x as OutboxItem;
  return !!i && typeof i === 'object' && !!i.payload && typeof i.payload.response_id === 'string' &&
    (i.state === 'pending' || i.state === 'rejected') && typeof i.createdAt === 'number';
}

export function createOutbox(store: KeyValueStore, now: () => number = Date.now): Outbox {
  function read(): OutboxItem[] {
    try {
      const raw = store.getItem(OUTBOX_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      const t = now();
      return arr.filter(valid).filter((i) => t - i.createdAt < (i.state === 'rejected' ? REJECTED_MAX_AGE_MS : PENDING_MAX_AGE_MS));
    } catch {
      return [];
    }
  }
  function write(items: OutboxItem[]): boolean {
    try {
      if (items.length === 0) store.removeItem(OUTBOX_KEY);
      else store.setItem(OUTBOX_KEY, JSON.stringify(items));
      return true;
    } catch {
      return false;
    }
  }
  return {
    add(payload) {
      const items = read();
      if (items.some((i) => i.payload.response_id === payload.response_id)) return true;
      // Keep the newest items if over capacity, but never drop a pending one for a rejected one.
      const next = [...items, { payload, state: 'pending' as const, attempts: 0, createdAt: now() }];
      while (next.length > OUTBOX_CAPACITY) {
        const idx = next.findIndex((i) => i.state === 'rejected');
        next.splice(idx >= 0 ? idx : 0, 1);
      }
      return write(next);
    },
    update(id, patch) {
      const items = read().map((i) => (i.payload.response_id === id ? { ...i, ...patch } : i));
      write(items);
    },
    remove(id) {
      write(read().filter((i) => i.payload.response_id !== id));
    },
    has: (id) => read().some((i) => i.payload.response_id === id),
    list: read,
    pending: (mode) => read().filter((i) => i.state === 'pending' && i.payload.mode === mode),
    purge() {
      try { store.removeItem(OUTBOX_KEY); } catch { /* nothing to do */ }
    },
  };
}
