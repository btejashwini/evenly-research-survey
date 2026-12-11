import { ALL_FIELDS, type Answers, type AnswerValue, type Field, type Screen } from './spec';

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
