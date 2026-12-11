// Ties the outbox and the sender together.
//
//   deliver(payload)  enqueue (durable) -> send -> remove on "recorded"
//   flush()           quietly re-send anything left behind (startup, back online)
//
// An in-flight map guarantees one request per response_id at a time, so a double-tap, a retry
// timer and a flush can never race each other. The server de-duplicates by response_id as well.

import type { ResponsePayload } from './payload';
import type { SendResult } from './submit';
import type { Outbox } from './outbox';
import type { SurveyMode, Transport } from '../config';

export type DeliverResult =
  | { kind: 'recorded'; duplicate: boolean }
  | { kind: 'retry'; reason: string }
  | { kind: 'rejected'; code: string; message: string };

export interface DeliveryDeps {
  transport: Transport;
  mode: SurveyMode;
  url: string | null;
  send: (url: string, payload: ResponsePayload) => Promise<SendResult>;
  outbox: Outbox;
  /** Test-mode convenience copy shown in the on-device test panel. */
  saveLocalCopy: (payload: ResponsePayload) => void;
}

export interface Delivery {
  deliver(payload: ResponsePayload): Promise<DeliverResult>;
  flush(): Promise<number>;
  /** Marks an id as being driven by the UI so flush() leaves it alone. */
  manage(id: string): void;
  release(id: string): void;
  /** Forget a response that will not be sent (e.g. rejected and then edited). */
  discard(id: string): void;
  /** Whether the response is durably queued on this device. */
  isQueued(id: string): boolean;
}

export function createDelivery(deps: DeliveryDeps): Delivery {
  const inFlight = new Map<string, Promise<DeliverResult>>();
  const managed = new Set<string>();

  function attempt(payload: ResponsePayload): Promise<DeliverResult> {
    const id = payload.response_id;
    const existing = inFlight.get(id);
    if (existing) return existing;

    const run = (async (): Promise<DeliverResult> => {
      if (deps.transport === 'local') {
        deps.saveLocalCopy(payload);
        return { kind: 'recorded', duplicate: false };
      }
      if (!deps.url) return { kind: 'retry', reason: 'no-url' };
      // If the device refuses to store it (private mode, full disk) we still try to send; the
      // response then lives only in memory and the UI keeps retrying while the page stays open.
      const queued = deps.outbox.add(payload);
      const t = Date.now();
      const r = await deps.send(deps.url, payload);
      if (r.kind === 'recorded') {
        deps.outbox.remove(id); // delivered: nothing may stay behind on this device
        if (deps.mode === 'test') deps.saveLocalCopy(payload);
        return r;
      }
      if (!queued) return r;
      const prev = deps.outbox.list().find((i) => i.payload.response_id === id);
      deps.outbox.update(id, {
        attempts: (prev?.attempts ?? 0) + 1,
        lastAttemptAt: t,
        lastError: r.kind === 'retry' ? r.reason : r.code,
        ...(r.kind === 'rejected' ? { state: 'rejected' as const } : {}),
      });
      return r;
    })().finally(() => inFlight.delete(id));

    inFlight.set(id, run);
    return run;
  }

  return {
    deliver: attempt,
    async flush() {
      if (deps.transport !== 'sheets') return 0;
      let done = 0;
      for (const item of deps.outbox.pending(deps.mode)) {
        const id = item.payload.response_id;
        if (managed.has(id) || inFlight.has(id)) continue;
        const r = await attempt(item.payload);
        if (r.kind === 'recorded') done++;
      }
      return done;
    },
    manage: (id) => { managed.add(id); },
    release: (id) => { managed.delete(id); },
    discard: (id) => { deps.outbox.remove(id); },
    isQueued: (id) => deps.outbox.has(id),
  };
}
