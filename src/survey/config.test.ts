import { describe, expect, it } from 'vitest';
import { resolveConfig, SUBMIT_URL_PATTERN } from '../config';

const URL_OK = 'https://script.google.com/macros/s/AKfycbxEXAMPLE_id-123/exec';

describe('resolveConfig', () => {
  it('defaults to local test mode with nothing set (safe by default)', () => {
    const c = resolveConfig({});
    expect(c).toMatchObject({ mode: 'test', transport: 'local', submitUrl: null, isTest: true, isLive: false, error: null });
  });

  it('test mode with a URL sends to the sheet (TEST tabs)', () => {
    expect(resolveConfig({ VITE_SUBMIT_URL: URL_OK })).toMatchObject({ mode: 'test', transport: 'sheets', submitUrl: URL_OK, error: null });
  });

  it('live mode with a valid URL is accepted in a production build', () => {
    expect(resolveConfig({ VITE_SURVEY_MODE: 'live', VITE_SUBMIT_URL: URL_OK, DEV: false })).toMatchObject({
      mode: 'live', transport: 'sheets', isLive: true, isTest: false, error: null,
    });
  });

  it('live mode without a URL fails closed instead of falling back to local storage', () => {
    const c = resolveConfig({ VITE_SURVEY_MODE: 'live', DEV: false });
    expect(c.error).toMatch(/needs a valid VITE_SUBMIT_URL/);
    expect(c.isLive).toBe(true);
  });

  it('live mode is blocked in the dev server unless explicitly allowed', () => {
    expect(resolveConfig({ VITE_SURVEY_MODE: 'live', VITE_SUBMIT_URL: URL_OK, DEV: true }).error).toMatch(/blocked in the development server/);
    expect(resolveConfig({ VITE_SURVEY_MODE: 'live', VITE_SUBMIT_URL: URL_OK, DEV: true, VITE_ALLOW_LIVE_IN_DEV: 'true' }).error).toBeNull();
  });

  it('rejects unknown modes and malformed URLs', () => {
    expect(resolveConfig({ VITE_SURVEY_MODE: 'production' }).error).toMatch(/must be "test" or "live"/);
    expect(resolveConfig({ VITE_SUBMIT_URL: 'http://script.google.com/macros/s/abc/exec' }).error).toMatch(/not a Google Apps Script/);
    expect(resolveConfig({ VITE_SUBMIT_URL: 'https://evil.example.com/macros/s/abc/exec' }).error).toMatch(/not a Google Apps Script/);
    expect(resolveConfig({ VITE_SUBMIT_URL: 'https://script.google.com/macros/s/abc/dev' }).error).toMatch(/not a Google Apps Script/);
  });

  it('is tolerant of case and whitespace in the mode', () => {
    expect(resolveConfig({ VITE_SURVEY_MODE: '  LIVE ', VITE_SUBMIT_URL: URL_OK }).mode).toBe('live');
    expect(resolveConfig({ VITE_SURVEY_MODE: '' }).mode).toBe('test');
  });

  it('accepts both Apps Script URL shapes and nothing lookalike', () => {
    expect(SUBMIT_URL_PATTERN.test('https://script.google.com/a/macros/example.org/s/AKfyc_1-2/exec')).toBe(true);
    expect(SUBMIT_URL_PATTERN.test('https://script.google.com/macros/s/AKfyc_1-2/exec?x=1')).toBe(false);
    expect(SUBMIT_URL_PATTERN.test('https://script.google.com.evil.test/macros/s/a/exec')).toBe(false);
  });
});
