import { describe, expect, it, vi } from 'vitest';
import { buildPayload } from './payload';
import { interpretResponse, retryDelayMs, sendResponse, RETRY_DELAYS_MS } from './submit';
import { createOutbox, OUTBOX_KEY, OUTBOX_CAPACITY, PENDING_MAX_AGE_MS, REJECTED_MAX_AGE_MS, type KeyValueStore } from './outbox';
import { createDelivery } from './delivery';

const mk = (id = 'r-1', mode: 'test' | 'live' = 'test') =>
  buildPayload({ q1_group_size: '2' } as never, { mode, responseId: id, respondentName: 'Teju', startedAt: 's', submittedAt: 'e' });

const okBody = (id: string, r = 'written', c = 'written') => JSON.stringify({ ok: true, response_id: id, stored: { responses: r, contacts: c } });

function memStore(): KeyValueStore & { data: Map<string, string>; failWrites: boolean } {
  const data = new Map<string, string>();
  const s = {
    data, failWrites: false,
    getItem: (k: string) => data.get(k) ?? null,
    setItem(k: string, v: string) { if (s.failWrites) throw new Error('quota'); data.set(k, v); },
    removeItem: (k: string) => { data.delete(k); },
  };
  return s;
}

describe('interpretResponse', () => {
  const p = mk();
  it('recorded only for a matching, fully stored ok reply', () => {
    expect(interpretResponse(200, okBody('r-1'), p)).toEqual({ kind: 'recorded', duplicate: false });
    expect(interpretResponse(200, okBody('r-1', 'duplicate', 'duplicate'), p)).toEqual({ kind: 'recorded', duplicate: true });
    expect(interpretResponse(200, okBody('r-1', 'written', 'duplicate'), p)).toEqual({ kind: 'recorded', duplicate: false });
  });
  it('never treats a doubtful success as recorded', () => {
    expect(interpretResponse(200, okBody('someone-else'), p).kind).toBe('retry');
    expect(interpretResponse(200, JSON.stringify({ ok: true, response_id: 'r-1' }), p).kind).toBe('retry');
    expect(interpretResponse(200, okBody('r-1', 'weird', 'written'), p).kind).toBe('retry');
    expect(interpretResponse(500, okBody('r-1'), p).kind).toBe('retry');
    expect(interpretResponse(200, JSON.stringify({ ok: 'true', response_id: 'r-1' }), p).kind).toBe('retry');
  });
  it('treats Google HTML pages, empty bodies, arrays and 5xx/429 as retry', () => {
    for (const [s, b] of [[200, '<html>Sign in</html>'], [200, ''], [200, '[]'], [200, 'null'], [503, 'x'], [429, '{}'], [404, 'nope']] as const) {
      expect(interpretResponse(s, b, p).kind).toBe('retry');
    }
  });
  it('honours retryable flag from the script', () => {
    expect(interpretResponse(200, JSON.stringify({ ok: false, code: 'busy', retryable: true, message: 'm' }), p).kind).toBe('retry');
    expect(interpretResponse(200, JSON.stringify({ ok: false, code: 'closed', retryable: true }), p).kind).toBe('retry');
    expect(interpretResponse(200, JSON.stringify({ ok: false, code: 'invalid', retryable: false, message: 'bad' }), p)).toEqual({ kind: 'rejected', code: 'invalid', message: 'bad' });
  });
});

describe('sendResponse', () => {
  it('posts text/plain with privacy-preserving options and the full payload', async () => {
    const p = mk();
    const fetchFn = vi.fn(async (_u: string, init: RequestInit) => {
      expect(init.method).toBe('POST');
      expect((init.headers as Record<string, string>)['Content-Type']).toBe('text/plain;charset=utf-8');
      expect(init.credentials).toBe('omit');
      expect(init.referrerPolicy).toBe('no-referrer');
      expect(JSON.parse(init.body as string)).toEqual(p);
      return new Response(okBody('r-1'), { status: 200 });
    });
    const r = await sendResponse('https://x/exec', p, { fetchFn: fetchFn as never });
    expect(r.kind).toBe('recorded');
  });
  it('maps network errors and timeouts to retry', async () => {
    const p = mk();
    expect(await sendResponse('u', p, { fetchFn: (async () => { throw new TypeError('Failed to fetch'); }) as never })).toEqual({ kind: 'retry', reason: 'network' });
    const hang = ((_u: string, init: RequestInit) => new Promise((_r, rej) => init.signal!.addEventListener('abort', () => rej(new DOMException('a', 'AbortError'))))) as never;
    expect(await sendResponse('u', p, { fetchFn: hang, timeoutMs: 10 })).toEqual({ kind: 'retry', reason: 'timeout' });
  });
});

describe('retryDelayMs', () => {
  it('grows, caps, and jitters within ±20%', () => {
    expect(retryDelayMs(0, () => 0.5)).toBe(RETRY_DELAYS_MS[0]);
    expect(retryDelayMs(99, () => 0.5)).toBe(RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1]);
    expect(retryDelayMs(1, () => 0)).toBe(Math.round(RETRY_DELAYS_MS[1] * 0.8));
    expect(retryDelayMs(1, () => 1)).toBe(Math.round(RETRY_DELAYS_MS[1] * 1.2));
  });
});

describe('outbox', () => {
  it('adds idempotently, updates, removes, and empties the key when drained', () => {
    const s = memStore(); const ob = createOutbox(s);
    expect(ob.add(mk('a'))).toBe(true); expect(ob.add(mk('a'))).toBe(true);
    expect(ob.list()).toHaveLength(1);
    ob.update('a', { attempts: 2, lastError: 'x' });
    expect(ob.list()[0]).toMatchObject({ attempts: 2, lastError: 'x', state: 'pending' });
    ob.remove('a');
    expect(s.data.has(OUTBOX_KEY)).toBe(false);
  });
  it('reports failure when storage is full or unavailable', () => {
    const s = memStore(); s.failWrites = true;
    expect(createOutbox(s).add(mk('a'))).toBe(false);
  });
  it('survives corrupt storage', () => {
    const s = memStore(); s.data.set(OUTBOX_KEY, '{not json'); expect(createOutbox(s).list()).toEqual([]);
    s.data.set(OUTBOX_KEY, JSON.stringify([{ nope: 1 }, 5, null])); expect(createOutbox(s).list()).toEqual([]);
  });
  it('expires old items and filters pending by mode', () => {
    const s = memStore(); let t = 1_000;
    const ob = createOutbox(s, () => t);
    ob.add(mk('t1', 'test')); ob.add(mk('l1', 'live')); ob.add(mk('rej', 'live')); ob.update('rej', { state: 'rejected' });
    expect(ob.pending('live').map((i) => i.payload.response_id)).toEqual(['l1']);
    expect(ob.pending('test').map((i) => i.payload.response_id)).toEqual(['t1']);
    t += REJECTED_MAX_AGE_MS + 1; expect(ob.list().map((i) => i.payload.response_id).sort()).toEqual(['l1', 't1']);
    t += PENDING_MAX_AGE_MS; expect(ob.list()).toEqual([]);
  });
  it('caps capacity, dropping rejected items first', () => {
    const ob = createOutbox(memStore());
    ob.add(mk('rej')); ob.update('rej', { state: 'rejected' });
    for (let i = 0; i < OUTBOX_CAPACITY; i++) ob.add(mk('p' + i));
    expect(ob.list()).toHaveLength(OUTBOX_CAPACITY);
    expect(ob.has('rej')).toBe(false); expect(ob.has('p0')).toBe(true);
  });
  it('purge clears everything', () => {
    const ob = createOutbox(memStore()); ob.add(mk('a')); ob.purge(); expect(ob.list()).toEqual([]);
  });
});

function setup(sendImpl: (u: string, p: ReturnType<typeof mk>) => Promise<never>, over: Record<string, unknown> = {}) {
  const store = memStore(); const outbox = createOutbox(store); const local: string[] = [];
  const send = vi.fn(sendImpl as never);
  const d = createDelivery({ transport: 'sheets', mode: 'test', url: 'https://x/exec', send, outbox, saveLocalCopy: (p: { response_id: string }) => local.push(p.response_id), ...over } as never);
  return { d, send, outbox, local, store };
}

describe('delivery', () => {
  it('queues before sending, and removes the item only after confirmation', async () => {
    let seen = false;
    const { d, outbox, store } = setup((async (_u: string, p: ReturnType<typeof mk>) => { seen = outbox.has(p.response_id); return { kind: 'recorded', duplicate: false }; }) as never);
    expect((await d.deliver(mk('a'))).kind).toBe('recorded');
    expect(seen).toBe(true);
    expect(outbox.list()).toEqual([]);
    expect(store.data.has(OUTBOX_KEY)).toBe(false); // nothing left behind on the device
  });
  it('keeps the response when the network fails, counting attempts', async () => {
    const { d, outbox } = setup((async () => ({ kind: 'retry', reason: 'network' })) as never);
    expect((await d.deliver(mk('a'))).kind).toBe('retry');
    await d.deliver(mk('a'));
    expect(outbox.list()[0]).toMatchObject({ state: 'pending', attempts: 2, lastError: 'network' });
  });
  it('marks rejected responses and does not re-flush them', async () => {
    const { d, outbox, send } = setup((async () => ({ kind: 'rejected', code: 'invalid', message: 'm' })) as never);
    await d.deliver(mk('a'));
    expect(outbox.list()[0].state).toBe('rejected');
    send.mockClear(); expect(await d.flush()).toBe(0); expect(send).not.toHaveBeenCalled();
  });
  it('sends only once for simultaneous deliveries of the same response (double-tap)', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const { d, send } = setup((async () => { await gate; return { kind: 'recorded', duplicate: false }; }) as never);
    const p = mk('a');
    const [x, y] = [d.deliver(p), d.deliver(p)];
    release();
    expect((await Promise.all([x, y])).map((r) => r.kind)).toEqual(['recorded', 'recorded']);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('still sends when the device cannot store it, and reports a retry if that fails', async () => {
    const ok = setup((async () => ({ kind: 'recorded', duplicate: false })) as never);
    ok.store.failWrites = true;
    expect((await ok.d.deliver(mk('a'))).kind).toBe('recorded');
    const bad = setup((async () => ({ kind: 'retry', reason: 'network' })) as never);
    bad.store.failWrites = true;
    expect((await bad.d.deliver(mk('a'))).kind).toBe('retry');
    expect(bad.d.isQueued('a')).toBe(false);
  });
  it('discard removes a queued response', async () => {
    const { d, outbox } = setup((async () => ({ kind: 'rejected', code: 'invalid', message: 'm' })) as never);
    await d.deliver(mk('a')); expect(d.isQueued('a')).toBe(true);
    d.discard('a'); expect(outbox.list()).toEqual([]);
  });
  it('flush resends leftovers for the current mode only, skipping managed ids', async () => {
    const { d, outbox, send } = setup((async () => ({ kind: 'recorded', duplicate: false })) as never);
    outbox.add(mk('t1', 'test')); outbox.add(mk('l1', 'live')); outbox.add(mk('m1', 'test'));
    d.manage('m1');
    expect(await d.flush()).toBe(1);
    expect(send).toHaveBeenCalledTimes(1);
    expect(outbox.list().map((i) => i.payload.response_id).sort()).toEqual(['l1', 'm1']);
    d.release('m1'); expect(await d.flush()).toBe(1);
  });
  it('test mode keeps a local copy only after confirmation; live mode never does', async () => {
    const t = setup((async () => ({ kind: 'retry', reason: 'x' })) as never);
    await t.d.deliver(mk('a')); expect(t.local).toEqual([]);
    const ok = setup((async () => ({ kind: 'recorded', duplicate: false })) as never);
    await ok.d.deliver(mk('a')); expect(ok.local).toEqual(['a']);
    const live = setup((async () => ({ kind: 'recorded', duplicate: false })) as never, { mode: 'live' });
    await live.d.deliver(mk('a', 'live')); expect(live.local).toEqual([]);
  });
  it('local transport never touches the network or the outbox', async () => {
    const { d, send, outbox, local } = setup((async () => ({ kind: 'retry', reason: 'x' })) as never, { transport: 'local', url: null });
    expect((await d.deliver(mk('a'))).kind).toBe('recorded');
    expect(send).not.toHaveBeenCalled(); expect(outbox.list()).toEqual([]); expect(local).toEqual(['a']);
  });
});

import { createDraftStore, LIVE_DRAFT_TTL_MS } from './storage';

describe('draft store', () => {
  const draft = { answers: { q1_group_size: '2' }, index: 1, stage: 'survey' as const, responseId: 'r', startedAt: 's', respondentName: 'Teju' };
  it('live drafts expire after the TTL and are removed', () => {
    const s = memStore(); let t = 1000;
    const ds = createDraftStore(() => s, LIVE_DRAFT_TTL_MS, () => t);
    ds.save(draft as never); expect(ds.load()?.respondentName).toBe('Teju');
    t += LIVE_DRAFT_TTL_MS + 1; expect(ds.load()).toBeNull(); expect(s.data.size).toBe(0);
  });
  it('drafts without a timestamp are discarded in live mode but kept in test mode', () => {
    const s = memStore(); s.data.set('evenly.draft.v1', JSON.stringify(draft));
    expect(createDraftStore(() => s, LIVE_DRAFT_TTL_MS).load()).toBeNull();
    s.data.set('evenly.draft.v1', JSON.stringify(draft));
    expect(createDraftStore(() => s, null).load()).not.toBeNull();
  });
  it('survives unavailable or throwing storage', () => {
    const ds = createDraftStore(() => null, null); ds.save(draft as never); expect(ds.load()).toBeNull(); ds.clear();
    const s = memStore(); s.failWrites = true; expect(() => createDraftStore(() => s, null).save(draft as never)).not.toThrow();
  });
});
