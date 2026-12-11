import { ALL_FIELDS, type Answers } from './spec';
import { isEmptyValue, isVisible } from './logic';
import { cleanName } from './respondent';

export const SURVEY_ID = 'evenly-research-survey';
export const SCHEMA_VERSION = '1.0';

export type SurveyModeValue = 'test' | 'live';

export type PayloadValue = string | string[] | null;

export interface ResponsePayload {
  schema_version: string;
  survey_id: string;
  /** "test" submissions are written to the TEST tabs, "live" ones to the live tabs. */
  mode: SurveyModeValue;
  response_id: string;
  /** Respondent's name from the welcome screen (trimmed, required). */
  Respondent_Name: string;
  started_at: string;
  /** null while previewing; set at submission. */
  submitted_at: string | null;
  /**
   * One key per survey field, in survey order. `null` means the field was not
   * shown or was left blank. Q6 (own behaviour) and Q7 (perception of others)
   * are separate keys.
   */
  answers: Record<string, PayloadValue>;
}

export function newResponseId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function buildPayload(
  answers: Answers,
  meta: {
    mode: SurveyModeValue;
    responseId: string;
    respondentName: string;
    startedAt: string;
    submittedAt: string | null;
  },
): ResponsePayload {
  const out: Record<string, PayloadValue> = {};
  for (const field of ALL_FIELDS) {
    const raw = answers[field.id];
    if (!isVisible(field, answers) || isEmptyValue(raw)) {
      out[field.id] = null;
    } else if (Array.isArray(raw)) {
      out[field.id] = [...raw];
    } else {
      out[field.id] = (raw as string).trim();
    }
  }
  return {
    schema_version: SCHEMA_VERSION,
    survey_id: SURVEY_ID,
    mode: meta.mode,
    response_id: meta.responseId,
    Respondent_Name: cleanName(meta.respondentName),
    started_at: meta.startedAt,
    submitted_at: meta.submittedAt,
    answers: out,
  };
}
