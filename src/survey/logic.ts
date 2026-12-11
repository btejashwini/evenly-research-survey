import { ALL_FIELDS, type Answers, type AnswerValue, type Field, type FieldVariant, type Screen } from './spec';

export const isVisible = (field: Field, answers: Answers): boolean =>
  !field.showIf || field.showIf(answers);

export const visibleFields = (screen: Screen, answers: Answers): Field[] =>
  screen.fields.filter((f) => isVisible(f, answers));

export const isEmptyValue = (v: AnswerValue | undefined): boolean => {
  if (v === undefined) return true;
  if (Array.isArray(v)) return v.length === 0;
  return v.trim().length === 0;
};

export const isAnswered = (field: Field, answers: Answers): boolean =>
  !isEmptyValue(answers[field.id]);

/** Visible required fields on this screen that have no answer yet. */
export const missingRequired = (screen: Screen, answers: Answers): Field[] =>
  visibleFields(screen, answers).filter((f) => f.required && !isAnswered(f, answers));

const DEFAULT_VARIANT = (field: Field): FieldVariant => ({
  label: field.label,
  placeholder: field.placeholder ?? '',
  inputType: 'text',
  kind: 'other',
});

/** Label, placeholder, input type and format kind for a field, following the answer it depends on. */
export function resolveField(field: Field, answers: Answers): FieldVariant {
  const v = field.variants;
  const chosen = v ? answers[v.dependsOn] : undefined;
  return (v && typeof chosen === 'string' && v.byValue[chosen]) || DEFAULT_VARIANT(field);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Returns an error message for a typed-in but badly formed value; blank is always fine (optional). */
export function formatProblem(field: Field, answers: Answers): string | null {
  const raw = answers[field.id];
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  const value = raw.trim();
  switch (resolveField(field, answers).kind) {
    case 'email':
      return EMAIL_RE.test(value) ? null : 'Please enter a valid email address, or leave this blank.';
    case 'phone': {
      const digits = value.replace(/[\s().-]/g, '').replace(/^\+/, '');
      return /^\d{7,15}$/.test(digits) ? null : 'Please enter a valid phone number, or leave this blank.';
    }
    default:
      return null;
  }
}

/** Everything that stops someone continuing from this screen, keyed by field id. */
export function screenProblems(screen: Screen, answers: Answers): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of visibleFields(screen, answers)) {
    if (f.required && !isAnswered(f, answers)) out[f.id] = 'Please choose an answer to continue.';
    else {
      const msg = formatProblem(f, answers);
      if (msg) out[f.id] = msg;
    }
  }
  return out;
}

/** WhatsApp and Phone call both take a phone number; Email, Instagram and Other do not mix. */
const detailsKind = (method: AnswerValue | undefined, field: Field | undefined): string | null =>
  field && typeof method === 'string' ? (field.variants?.byValue[method]?.kind ?? null) : null;

/**
 * Drops answers to fields that are no longer visible. Repeats until stable so
 * that chains of follow-ups (a hidden field that itself gates another) clear too.
 */
export function prune(answers: Answers): Answers {
  let current = { ...answers };
  let changed = true;
  while (changed) {
    changed = false;
    for (const field of ALL_FIELDS) {
      if (field.id in current && !isVisible(field, current)) {
        delete current[field.id];
        changed = true;
      }
    }
  }
  return current;
}

/** Returns a new answers object with one answer set (or removed if empty), then pruned. */
export function setAnswer(answers: Answers, id: string, value: AnswerValue | undefined): Answers {
  const next = { ...answers };
  // Changing the contact method to a different kind of detail (number -> email, ...) would leave
  // a stale value in the box, so it is cleared. WhatsApp <-> Phone call keeps the number.
  const dependent = ALL_FIELDS.find((f) => f.variants?.dependsOn === id);
  if (dependent && detailsKind(answers[id], dependent) !== detailsKind(value, dependent)) {
    delete next[dependent.id];
  }
  if (value === undefined || (Array.isArray(value) && value.length === 0)) {
    delete next[id];
  } else {
    next[id] = value;
  }
  return prune(next);
}

/** Multi-choice toggle that respects an exclusive option ("We don't use any specific tool"). */
export function toggleMulti(current: string[], option: string, exclusive?: string): string[] {
  if (current.includes(option)) return current.filter((o) => o !== option);
  if (exclusive && option === exclusive) return [option];
  return [...current.filter((o) => o !== exclusive), option];
}
