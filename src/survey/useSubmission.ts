// Drives one submission from the Review screen: send, wait, retry, and finally "recorded".
//
// Rules:
//  - The payload is built once (first Submit), so submitted_at never changes between retries.
//  - A ref guard makes a second tap while a request is running a no-op (duplicate protection;
//    the server also de-duplicates by response_id).
//  - Up to MAX_AUTO_RETRIES automatic retries with backoff, then the person gets a "Try again" button.
//  - Coming back online or returning to the tab retries immediately.
//  - onRecorded fires only after the server has confirmed the write.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ResponsePayload } from './payload';
import type { Delivery } from './delivery';
import { retryDelayMs } from './submit';

export const MAX_AUTO_RETRIES = 5;

export type SubmitState =
  | { status: 'idle' }
  | { status: 'sending' }
  | { status: 'waiting' } // an automatic retry is scheduled
  | { status: 'failed' } // automatic retries used up; waiting for the person
  | { status: 'rejected'; message: string };

export interface UseSubmission {
  state: SubmitState;
  /** True while the review screen must not be edited (the response is being delivered). */
  locked: boolean;
  submit: (build: () => ResponsePayload) => void;
  retryNow: () => void;
  /** After a rejection: forget the old payload so the person can edit and submit a fresh one. */
  reset: () => void;
}

interface Options {
  delivery: Delivery;
  onQueued: () => void;
  onRecorded: (payload: ResponsePayload) => void;
}

export function useSubmission({ delivery, onQueued, onRecorded }: Options): UseSubmission {
  const [state, setState] = useState<SubmitState>({ status: 'idle' });
  const payloadRef = useRef<ResponsePayload | null>(null);
  const busyRef = useRef(false);
  const attemptsRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const cbRef = useRef({ onQueued, onRecorded });
  cbRef.current = { onQueued, onRecorded };
  const queuedNotified = useRef(false);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const attempt = useCallback(async () => {
    const payload = payloadRef.current;
    if (!payload || busyRef.current) return;
    busyRef.current = true;
    clearTimer();
    setState({ status: 'sending' });
    delivery.manage(payload.response_id);
    try {
      const r = await delivery.deliver(payload);
      if (!queuedNotified.current && delivery.isQueued(payload.response_id)) {
        queuedNotified.current = true;
        cbRef.current.onQueued();
      }
      if (r.kind === 'recorded') {
        payloadRef.current = null;
        delivery.release(payload.response_id);
        setState({ status: 'idle' });
        cbRef.current.onRecorded(payload);
        return;
      }
      if (r.kind === 'rejected') {
        setState({ status: 'rejected', message: r.message });
        return;
      }
      attemptsRef.current += 1;
      if (attemptsRef.current > MAX_AUTO_RETRIES) {
        setState({ status: 'failed' });
      } else {
        setState({ status: 'waiting' });
        timerRef.current = window.setTimeout(() => void attempt(), retryDelayMs(attemptsRef.current - 1));
      }
    } finally {
      busyRef.current = false;
    }
  }, [delivery]);

  const submit = useCallback((build: () => ResponsePayload) => {
    if (busyRef.current) return; // double-tap
    if (!payloadRef.current) {
      payloadRef.current = build();
      attemptsRef.current = 0;
      queuedNotified.current = false;
    }
    void attempt();
  }, [attempt]);

  const retryNow = useCallback(() => {
    if (busyRef.current || !payloadRef.current) return;
    attemptsRef.current = 0;
    void attempt();
  }, [attempt]);

  const reset = useCallback(() => {
    clearTimer();
    if (payloadRef.current) {
      delivery.release(payloadRef.current.response_id);
      delivery.discard(payloadRef.current.response_id);
    }
    payloadRef.current = null;
    attemptsRef.current = 0;
    setState({ status: 'idle' });
  }, [delivery]);

  // Retry as soon as the network is back or the person returns to the page.
  useEffect(() => {
    const kick = () => {
      const s = stateRef.current.status;
      if ((s === 'waiting' || s === 'failed') && !busyRef.current) {
        attemptsRef.current = 0;
        void attempt();
      }
    };
    const onVisible = () => { if (document.visibilityState === 'visible') kick(); };
    window.addEventListener('online', kick);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', kick);
      document.removeEventListener('visibilitychange', onVisible);
      clearTimer();
    };
  }, [attempt]);

  // Warn before leaving while a response is still unconfirmed.
  const pending = state.status === 'sending' || state.status === 'waiting' || state.status === 'failed';
  useEffect(() => {
    if (!pending) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [pending]);

  return { state, locked: pending, submit, retryNow, reset };
}
