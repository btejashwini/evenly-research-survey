// Sending one response to the Google Apps Script web app, and deciding what the reply means.
//
// Nothing here ever claims success unless the script said so explicitly:
//   recorded = HTTP 2xx + JSON { ok:true, response_id:<ours>, stored:{responses,contacts} both
//              "written" or "duplicate" }.
// Everything else is either "retry" (try again later, the answer is kept) or "rejected"
// (the server says this response can never be accepted).

import type { ResponsePayload } from './payload';

export type SendResult =
  | { kind: 'recorded'; duplicate: boolean }
  | { kind: 'retry'; reason: string }
  | { kind: 'rejected'; code: string; message: string };

const OK_STORED = new Set(['written', 'duplicate']);

function parse(bodyText: string): unknown {
  try {
    return JSON.parse(bodyText);
  } catch {
    return undefined;
  }
}

export function interpretResponse(status: number, bodyText: string, payload: ResponsePayload): SendResult {
  const body = parse(bodyText) as Record<string, unknown> | undefined;
  const isObj = body !== undefined && body !== null && typeof body === 'object' && !Array.isArray(body);

  if (isObj && body.ok === true) {
    const stored = body.stored as Record<string, unknown> | undefined;
    const fine =
      status >= 200 && status < 300 &&
      body.response_id === payload.response_id &&
      !!stored && OK_STORED.has(String(stored.responses)) && OK_STORED.has(String(stored.contacts));
    if (!fine) return { kind: 'retry', reason: 'unexpected-success-shape' };
    return { kind: 'recorded', duplicate: stored!.responses === 'duplicate' && stored!.contacts === 'duplicate' };
  }

  if (isObj && body.ok === false) {
    if (body.retryable === false) {
      return { kind: 'rejected', code: String(body.code ?? 'rejected').slice(0, 30), message: String(body.message ?? '').slice(0, 300) };
    }
    return { kind: 'retry', reason: `server-${String(body.code ?? 'error').slice(0, 30)}` };
  }

  // Not our JSON: Google error/login page, proxy page, empty body, 5xx, 429, ...
  if (status === 408 || status === 429 || status >= 500) return { kind: 'retry', reason: `http-${status}` };
  return { kind: 'retry', reason: 'unreadable-reply' };
}

export interface SendOptions {
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

export async function sendResponse(url: string, payload: ResponsePayload, opts: SendOptions = {}): Promise<SendResult> {
  const fetchFn = opts.fetchFn ?? fetch.bind(globalThis);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 20000);
  try {
    const res = await fetchFn(url, {
      method: 'POST',
      // text/plain keeps this a "simple" request: Apps Script cannot answer a CORS preflight.
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      redirect: 'follow',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    });
    const text = await res.text();
    return interpretResponse(res.status, text, payload);
  } catch (e) {
    const aborted = e instanceof DOMException && e.name === 'AbortError';
    return { kind: 'retry', reason: aborted ? 'timeout' : 'network' };
  } finally {
    clearTimeout(timer);
  }
}

export const RETRY_DELAYS_MS = [2000, 5000, 10000, 20000, 40000];

/** Backoff with about ±20% jitter so a crowd of phones does not retry in lockstep. */
export function retryDelayMs(attempt: number, rand: () => number = Math.random): number {
  const base = RETRY_DELAYS_MS[Math.min(Math.max(attempt, 0), RETRY_DELAYS_MS.length - 1)];
  return Math.round(base * (0.8 + rand() * 0.4));
}
