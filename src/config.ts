// Runtime configuration, resolved once from Vite environment variables.
//
//   VITE_SURVEY_MODE   "test" (default) or "live"
//   VITE_SUBMIT_URL    Google Apps Script web-app URL (…/exec)
//
// Safe by default: with nothing set the app runs in local test mode and sends nothing.
// Live mode must be asked for explicitly and always needs a valid URL; if anything is
// wrong the app refuses to run instead of quietly doing the wrong thing.

export type SurveyMode = 'test' | 'live';
/** "sheets" posts to the Apps Script; "local" keeps responses only in this browser (test mode only). */
export type Transport = 'sheets' | 'local';

export interface SurveyConfig {
  mode: SurveyMode;
  transport: Transport;
  submitUrl: string | null;
  isLive: boolean;
  isTest: boolean;
  /** Technical description of a configuration problem; null when everything is fine. */
  error: string | null;
}

export interface RawEnv {
  DEV?: boolean;
  VITE_SURVEY_MODE?: string;
  VITE_SUBMIT_URL?: string;
  VITE_ALLOW_LIVE_IN_DEV?: string;
}

/** https://script.google.com/macros/s/<id>/exec  or the Workspace form …/a/macros/<domain>/s/<id>/exec */
export const SUBMIT_URL_PATTERN =
  /^https:\/\/script\.google\.com\/(?:macros\/s|a\/macros\/[A-Za-z0-9.-]+\/s)\/[A-Za-z0-9_-]+\/exec$/;

export function resolveConfig(env: RawEnv): SurveyConfig {
  const problems: string[] = [];

  const rawMode = (env.VITE_SURVEY_MODE ?? 'test').trim().toLowerCase() || 'test';
  let mode: SurveyMode = 'test';
  if (rawMode === 'live' || rawMode === 'test') {
    mode = rawMode;
  } else {
    problems.push(`VITE_SURVEY_MODE must be "test" or "live" (got "${rawMode.slice(0, 20)}").`);
  }

  const rawUrl = (env.VITE_SUBMIT_URL ?? '').trim();
  let submitUrl: string | null = null;
  if (rawUrl) {
    if (SUBMIT_URL_PATTERN.test(rawUrl)) {
      submitUrl = rawUrl;
    } else {
      problems.push('VITE_SUBMIT_URL is not a Google Apps Script web-app URL ending in /exec.');
    }
  }

  if (mode === 'live') {
    if (!submitUrl) problems.push('Live mode needs a valid VITE_SUBMIT_URL.');
    if (env.DEV && env.VITE_ALLOW_LIVE_IN_DEV !== 'true') {
      problems.push('Live mode is blocked in the development server (set VITE_ALLOW_LIVE_IN_DEV=true to override).');
    }
  }

  return {
    mode,
    transport: submitUrl ? 'sheets' : 'local',
    submitUrl,
    isLive: mode === 'live',
    isTest: mode === 'test',
    error: problems.length ? problems.join(' ') : null,
  };
}

export const config: SurveyConfig = resolveConfig(import.meta.env as unknown as RawEnv);
