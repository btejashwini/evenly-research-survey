// Frontend answers -> frontend payload builder -> the real Apps Script, for every contact method.
// Checks that contact data lands only in the Interview Contacts tab, and that "No" stores no details.
import { describe, it, expect, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { loadScript } from './fakeGoogle.mjs';
import { setAnswer } from '../../src/survey/logic.ts';
import { buildPayload } from '../../src/survey/payload.ts';

const NAME = 'Zed Zephyr';
const T = { r: 'TEST Survey Responses', c: 'TEST Interview Contacts' };
let h;
beforeEach(() => { h = loadScript(); h.setClock('2026-12-11T10:05:30.000Z'); h.setup(); });

// Answers typed by a respondent, built the same way the app builds them (setAnswer prunes hidden ones).
function respondentAnswers(extra) {
  let a = {};
  const set = (id, v) => { a = setAnswer(a, id, v); };
  const opt = (id) => h.schema.FIELDS.find((f) => f.id === id).options;
  set('q1_frequency', opt('q1_frequency')[0]);
  set('q2_activities', [opt('q2_activities')[0]]);
  set('q3_payment_method', opt('q3_payment_method')[0]);
  set('q4_split_method', opt('q4_split_method')[0]);
  set('q5_after_payment', opt('q5_after_payment')[1]);
  set('q5_settle_time', opt('q5_settle_time')[2]);
  set('q8_followup', opt('q8_followup')[0]);
  set('q8_followup_method', opt('q8_followup_method')[1]);
  set('q9_tools', [opt('q9_tools')[0]]);
  set('q10_effectiveness', opt('q10_effectiveness')[0]);
  extra(set);
  return a;
}
function send(extra) {
  const p = buildPayload(respondentAnswers(extra), {
    mode: 'test', responseId: randomUUID(), respondentName: NAME,
    startedAt: '2026-12-11T10:00:00.000Z', submittedAt: '2026-12-11T10:05:00.000Z',
  });
  return { p, res: h.post(p) };
}
const col = (cols, name) => cols.indexOf(name);
const rows = (tab, n) => h.sheet(tab).dataRows(n);

describe('every contact method is stored in the separate Interview Contacts tab', () => {
  it.each([
    ['WhatsApp', '+91 98765 43210'],
    ['Phone call', '098765 43210'],
    ['Email', 'zed@example.com'],
    ['Instagram DM', '@zed.zephyr'],
    ['Other', 'Telegram @zed, evenings'],
  ])('%s', (method, details) => {
    const { res } = send((set) => { set('interview_open', 'Yes'); set('interview_contact_method', method); set('interview_contact_details', details); });
    expect(res).toMatchObject({ ok: true, stored: { responses: 'written', contacts: 'written' } });
    const rc = h.schema.CONTACT_COLUMNS, rr = h.schema.RESPONSE_COLUMNS;
    const c = rows(T.c, rc.length)[0], r = rows(T.r, rr.length)[0];
    expect(c[col(rc, 'Respondent_Name')]).toBe(NAME);          // the one name, from the welcome screen
    expect(c[col(rc, 'interview_open')]).toBe('Yes');
    expect(c[col(rc, 'interview_name')]).toBe('');               // retired field stays empty
    expect(c[col(rc, 'interview_contact_method')]).toBe(method);
    // Stage 1 formula protection: text starting with = + - @ is stored with a leading apostrophe
    const stored = /^[=+\-@]/.test(details) ? "'" + details : details;
    expect(c[col(rc, 'interview_contact_details')]).toBe(stored);
    const research = JSON.stringify(r);
    expect(research).not.toContain(NAME);
    expect(research).not.toContain(details);
    expect(rr.some((x) => x.startsWith('interview_') || x === 'Respondent_Name')).toBe(false);
  });

  it('Yes with a method but no details is accepted (details optional)', () => {
    const { res } = send((set) => { set('interview_open', 'Yes'); set('interview_contact_method', 'Email'); });
    expect(res.ok).toBe(true);
    const rc = h.schema.CONTACT_COLUMNS, c = rows(T.c, rc.length)[0];
    expect(c[col(rc, 'interview_contact_method')]).toBe('Email');
    expect(c[col(rc, 'interview_contact_details')]).toBe('');
  });

  it('Yes with neither method nor details is accepted', () => {
    const { res } = send((set) => set('interview_open', 'Yes'));
    expect(res.ok).toBe(true);
    const rc = h.schema.CONTACT_COLUMNS, c = rows(T.c, rc.length)[0];
    expect(c[col(rc, 'interview_open')]).toBe('Yes');
    expect(['interview_contact_method', 'interview_contact_details', 'interview_name'].map((k) => c[col(rc, k)])).toEqual(['', '', '']);
  });

  it('No stores no contact details, even if the respondent filled them in first', () => {
    const { p, res } = send((set) => {
      set('interview_open', 'Yes'); set('interview_contact_method', 'Email'); set('interview_contact_details', 'zed@example.com');
      set('interview_open', 'No');
    });
    expect(res.ok).toBe(true);
    expect(p.answers.interview_contact_method).toBeNull();
    const rc = h.schema.CONTACT_COLUMNS, c = rows(T.c, rc.length)[0];
    expect(c[col(rc, 'interview_open')]).toBe('No');
    expect(['interview_contact_method', 'interview_contact_details', 'interview_name'].map((k) => c[col(rc, k)])).toEqual(['', '', '']);
    expect(JSON.stringify(rows(T.c, rc.length))).not.toContain('zed@example.com');
  });

  it('the script still refuses contact details without consent', () => {
    const p = buildPayload(respondentAnswers((set) => set('interview_open', 'No')), {
      mode: 'test', responseId: randomUUID(), respondentName: NAME, startedAt: '2026-12-11T10:00:00.000Z', submittedAt: '2026-12-11T10:05:00.000Z',
    });
    p.answers.interview_contact_details = 'zed@example.com';
    expect(h.post(p).ok).toBe(false);
  });
});
