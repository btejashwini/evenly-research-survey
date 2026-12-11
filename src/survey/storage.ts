// On-device storage.
//
// Test mode keeps drafts and the test-response list in localStorage (so testers can reload).
// Live mode is stricter, because respondents may share a phone or computer:
//   - an unfinished draft lives in sessionStorage (gone when the tab closes) and expires after 2 hours;
//   - no list of submitted responses is ever kept or shown;
//   - legacy test keys are wiped on startup.
// Responses waiting to be delivered live in the outbox (outbox.ts), never in the draft.
import type { Answers } from './spec';
import type { ResponsePayload } from './payload';
import type { KeyValueStore } from './outbox';
import { config } from '../config';

const RESPONSES_KEY = 'evenly.testResponses.v1';
const DRAFT_KEY = 'evenly.draft.v1';
export const LIVE_DRAFT_TTL_MS = 2 * 3600 * 1000;

export interface Draft {
  answers: Answers;
  index: number;
  stage: 'survey' | 'review';
  responseId: string;
  startedAt: string;
  respondentName?: string;
  savedAt?: number;
}

export interface DraftStore {
  load(): Draft | null;
  save(draft: Draft): void;
  clear(): void;
}

/** `ttlMs = null` means drafts never expire (test mode). */
export function createDraftStore(
  getStore: () => KeyValueStore | null,
  ttlMs: number | null,
  now: () => number = Date.now,
): DraftStore {
  return {
    load() {
      try {
        const raw = getStore()?.getItem(DRAFT_KEY);
        if (!raw) return null;
        const d = JSON.parse(raw) as Draft;
        if (!d || typeof d !== 'object' || !d.answers || typeof d.index !== 'number') return null;
        if (ttlMs !== null && (typeof d.savedAt !== 'number' || now() - d.savedAt > ttlMs)) {
          getStore()?.removeItem(DRAFT_KEY);
          return null;
        }
        return d;
      } catch {
        return null;
      }
    },
    save(draft) {
      try {
        getStore()?.setItem(DRAFT_KEY, JSON.stringify({ ...draft, savedAt: now() }));
      } catch {
        /* storage unavailable: the survey still works, it just will not survive a reload */
      }
    },
    clear() {
      try {
        getStore()?.removeItem(DRAFT_KEY);
      } catch {
        /* ignore */
      }
    },
  };
}

const safe = (f: () => Storage): KeyValueStore | null => {
  try {
    return f();
  } catch {
    return null;
  }
};

const draftStore = config.isLive
  ? createDraftStore(() => safe(() => window.sessionStorage), LIVE_DRAFT_TTL_MS)
  : createDraftStore(() => safe(() => window.localStorage), null);

export const loadDraft = (): Draft | null => draftStore.load();
export const saveDraft = (d: Draft): void => draftStore.save(d);
export const clearDraft = (): void => draftStore.clear();

// ---- test-mode response list (never used in live mode) ----

function read<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export const loadResponses = (): ResponsePayload[] => {
  if (config.isLive) return [];
  const data = read<ResponsePayload[]>(RESPONSES_KEY);
  return Array.isArray(data) ? data : [];
};

/** Returns false when the browser refused to store it. Always a no-op in live mode. */
export const saveResponse = (payload: ResponsePayload): boolean => {
  if (config.isLive) return true;
  try {
    window.localStorage.setItem(RESPONSES_KEY, JSON.stringify([...loadResponses(), payload]));
    return true;
  } catch {
    return false;
  }
};

export function clearResponses(): void {
  try {
    window.localStorage.removeItem(RESPONSES_KEY);
  } catch {
    /* ignore */
  }
}

/** Live mode: remove anything a test session may have left behind on this device. */
export function wipeTestLeftovers(): void {
  try {
    window.localStorage.removeItem(RESPONSES_KEY);
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* ignore */
  }
}
