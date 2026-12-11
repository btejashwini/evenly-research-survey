// Test-mode storage: everything stays in this browser's localStorage.
// Nothing is sent over the network.
import type { Answers } from './spec';
import type { ResponsePayload } from './payload';

const RESPONSES_KEY = 'evenly.testResponses.v1';
const DRAFT_KEY = 'evenly.draft.v1';

export interface Draft {
  answers: Answers;
  index: number;
  stage: 'survey' | 'review';
  responseId: string;
  startedAt: string;
  respondentName?: string;
}

function read<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export const loadResponses = (): ResponsePayload[] => {
  const data = read<ResponsePayload[]>(RESPONSES_KEY);
  return Array.isArray(data) ? data : [];
};

export const saveResponse = (payload: ResponsePayload): boolean =>
  write(RESPONSES_KEY, [...loadResponses(), payload]);

export function clearResponses(): void {
  try {
    window.localStorage.removeItem(RESPONSES_KEY);
  } catch {
    /* ignore */
  }
}

export const loadDraft = (): Draft | null => {
  const d = read<Draft>(DRAFT_KEY);
  if (!d || typeof d !== 'object' || !d.answers || typeof d.index !== 'number') return null;
  return d;
};

export const saveDraft = (draft: Draft): void => {
  write(DRAFT_KEY, draft);
};

export function clearDraft(): void {
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* ignore */
  }
}
