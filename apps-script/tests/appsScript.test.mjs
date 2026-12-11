import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadScript } from './fakeGoogle.mjs';
import { ALL_FIELDS } from '../../src/survey/spec.ts';
import { buildSchemaSource } from '../../scripts/schema-source.ts';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const T = { r: 'TEST Survey Responses', c: 'TEST Interview Contacts', lr: 'Survey Responses', lc: 'Interview Contacts' };
const NOW = '2026-12-11T10:05:30.000Z';

let h; // harness
const opts = (id) => h.schema.FIELDS.find((f) => f.id === id).options;

function payload(mutate) {
  const answers = Object.fromEntries(h.schema.FIELDS.map((f) => [f.id, null]));
  Object.assign(answers, {
    q1_frequency: opts('q1_frequency')[0],
    q2_activities: [opts('q2_activities')[0], opts('q2_activities')[6]],
    q3_payment_method: opts('q3_payment_method')[0],
    q3_self_agreed: 'TEST agreed',
    q4_split_method: opts('q4_split_method')[0],
    q5_after_payment: opts('q5_after_payment')[1],
    q5_settle_time: opts('q5_settle_time')[2],
    q6_own_delay_reason: opts('q6_own_delay_reason')[0],
    q7_perceived_delay_reason: opts('q7_perceived_delay_reason')[1],
    q8_followup: opts('q8_followup')[0],
    q8_followup_method: opts('q8_followup_method')[1],
    q9_tools: [opts('q9_tools')[0], opts('q9_tools')[2]],
    q10_effectiveness: opts('q10_effectiveness')[0],
    interview_open: 'No',
  });
  const p = {
    schema_version: '1.0', survey_id: 'evenly-research-survey', mode: 'test',
    response_id: randomUUID(), Respondent_Name: 'TEST Person',
    started_at: '2026-12-11T10:00:00.000Z', submitted_at: '2026-12-11T10:05:00.000Z', answers,
  };
  if (mutate) mutate(p);
  return p;
}

const rows = (name, n) => h.sheet(name).dataRows(n);
const respCols = () => h.schema.RESPONSE_COLUMNS;
const contCols = () => h.schema.CONTACT_COLUMNS;
const col = (cols, name) => cols.indexOf(name);

beforeEach(() => {
  h = loadScript();
  h.setClock(NOW);
  h.setup();
});

describe('setup()', () => {
  it('creates all five tabs with the expected headers and plain-text formats', () => {
    for (const name of [T.r, T.c, T.lr, T.lc, 'Codebook']) expect(h.sheet(name)).not.toBeNull();
    expect(h.sheet(T.r).rowValues(1, 35)).toEqual(respCols());
    expect(h.sheet(T.lr).rowValues(1, 35)).toEqual(respCols());
    expect(h.sheet(T.c).rowValues(1, 8)).toEqual(contCols());
    expect(h.sheet(T.lc).rowValues(1, 8)).toEqual(contCols());
    expect(h.sheet(T.r).formats.get('5,10')).toBe('@');
    expect(h.sheet(T.r).formats.get('5,7')).toBe('0'); // duration_seconds
    expect(h.sheet(T.r).frozen).toBe(1);
  });

  it('keeps live collection OFF and test collection ON by default', () => {
    expect(h.props.get('ACCEPTING_LIVE')).toBe('false');
    expect(h.props.get('ACCEPTING_TEST')).toBe('true');
    expect(h.props.get('RATE_LIMIT_PER_MIN')).toBe('30');
    expect(h.props.get('DAILY_CAP')).toBe('1000');
  });

  it('is idempotent and never overwrites existing settings or data', () => {
    h.props.set('RATE_LIMIT_PER_MIN', '7');
    h.props.set('ACCEPTING_LIVE', 'true');
    h.post(payload());
    h.setup();
    expect(h.props.get('RATE_LIMIT_PER_MIN')).toBe('7');
    expect(h.props.get('ACCEPTING_LIVE')).toBe('true');
    expect(rows(T.r, 35)).toHaveLength(1);
  });

  it('adds new columns at the end when the schema grows, keeping data', () => {
    h.post(payload());
    const s = h.sheet(T.r);
    s.cells.delete('1,35'); s.cells.delete('1,34');
    h.setup();
    expect(s.rowValues(1, 35)).toEqual(respCols());
    expect(rows(T.r, 35)).toHaveLength(1);
  });

  it('refuses to touch a tab whose headers conflict', () => {
    h.sheet(T.r).setCell(1, 9, 'something_else');
    expect(() => h.setup()).toThrow(/different header/);
  });

  it('writes a Codebook containing every field and its exact question wording', () => {
    const book = h.sheet('Codebook');
    const text = Array.from(book.cells.values()).join('\n');
    expect(book.getLastRow()).toBe(h.schema.CODEBOOK.length + 1);
    for (const f of ALL_FIELDS) {
      expect(text).toContain(f.id);
      expect(text).toContain(f.label);
      // the contact-method dropdown is stored as plain text, so its options are not part of the schema
      if (f.type !== 'select') for (const o of f.options ?? []) expect(text).toContain(o);
    }
  });

  it('enable/disable helpers flip the switches', () => {
    h.ctx.enableLiveCollection();
    expect(h.props.get('ACCEPTING_LIVE')).toBe('true');
    h.ctx.disableLiveCollection();
    expect(h.props.get('ACCEPTING_LIVE')).toBe('false');
  });
});

describe('recording a valid response', () => {
  it('writes research answers and contacts to the TEST tabs only, linked by response_id', () => {
    const p = payload((x) => { x.Respondent_Name = '  TEST Teju  '; });
    const res = h.post(p);
    expect(res).toEqual({ ok: true, response_id: p.response_id, stored: { responses: 'written', contacts: 'written' } });
    expect(rows(T.r, 35)).toHaveLength(1);
    expect(rows(T.c, 8)).toHaveLength(1);
    expect(rows(T.lr, 35)).toHaveLength(0);
    expect(rows(T.lc, 8)).toHaveLength(0);
    expect(rows(T.r, 35)[0][0]).toBe(p.response_id);
    expect(rows(T.c, 8)[0][0]).toBe(p.response_id);
  });

  it('never writes beyond the defined columns in either tab', () => {
    h.post(payload((x) => { x.answers.interview_open = 'Yes'; x.answers.interview_name = 'TEST'; }));
    expect(h.sheet(T.r).getLastColumn()).toBe(35);
    expect(h.sheet(T.c).getLastColumn()).toBe(8);
  });

  it('keeps names and contact details out of the research tab', () => {
    const p = payload((x) => {
      x.Respondent_Name = 'TEST Zed';
      Object.assign(x.answers, { interview_open: 'Yes', interview_name: 'TEST Contact', interview_contact_method: 'TEST method', interview_contact_details: 'TEST details' });
    });
    h.post(p);
    expect(respCols().filter((c) => c.startsWith('interview_') || c === 'Respondent_Name')).toEqual([]);
    const flat = rows(T.r, 35)[0].join('|');
    for (const secret of ['TEST Zed', 'TEST Contact', 'TEST method', 'TEST details']) expect(flat).not.toContain(secret);
    const c = rows(T.c, 8)[0];
    expect(c[col(contCols(), 'Respondent_Name')]).toBe('TEST Zed');
    expect(c[col(contCols(), 'interview_open')]).toBe('Yes');
    expect(c[col(contCols(), 'interview_name')]).toBe('TEST Contact');
    expect(c[col(contCols(), 'interview_contact_method')]).toBe('TEST method');
    expect(c[col(contCols(), 'interview_contact_details')]).toBe('TEST details');
  });

  it('writes a contacts row for every response, even when no interview is wanted', () => {
    h.post(payload());
    const c = rows(T.c, 8)[0];
    expect(c[col(contCols(), 'Respondent_Name')]).toBe('TEST Person');
    expect(c[col(contCols(), 'interview_open')]).toBe('No');
    expect(c[col(contCols(), 'interview_name')]).toBe('');
  });

  it('stores multi-select answers as "A | B" and empty answers as blank cells', () => {
    const p = payload();
    h.post(p);
    const r = rows(T.r, 35)[0];
    expect(r[col(respCols(), 'q2_activities')]).toBe(`${opts('q2_activities')[0]} | ${opts('q2_activities')[6]}`);
    expect(r[col(respCols(), 'q9_tools')]).toBe(`${opts('q9_tools')[0]} | ${opts('q9_tools')[2]}`);
    expect(r[col(respCols(), 'q11_one_change')]).toBe('');
    expect(r[col(respCols(), 'q3_multi_decision')]).toBe('');
  });

  it('keeps Q6 and Q7 (and their "other" fields) in separate columns', () => {
    const p = payload((x) => {
      Object.assign(x.answers, {
        q6_own_delay_reason: 'Other.', q6_own_delay_reason_other: 'TEST own',
        q7_perceived_delay_reason: 'Other.', q7_perceived_delay_reason_other: 'TEST others',
      });
    });
    h.post(p);
    const r = rows(T.r, 35)[0];
    expect(r[col(respCols(), 'q6_own_delay_reason_other')]).toBe('TEST own');
    expect(r[col(respCols(), 'q7_perceived_delay_reason_other')]).toBe('TEST others');
    expect(new Set(['q6_own_delay_reason', 'q7_perceived_delay_reason']).size).toBe(2);
  });

  it('preserves every conditional answer that was sent', () => {
    const p = payload((x) => {
      Object.assign(x.answers, {
        q2_activities_other: 'TEST other', q3_self_communication: 'TEST comm', q8_feeling_asking: 'TEST feel',
        q10_stopped_tool: 'Yes', q10_stop_reason: 'TEST stop', q11_one_change: 'TEST change',
      });
    });
    h.post(p);
    const r = rows(T.r, 35)[0];
    for (const [k, v] of Object.entries({ q2_activities_other: 'TEST other', q3_self_communication: 'TEST comm', q8_feeling_asking: 'TEST feel', q10_stopped_tool: 'Yes', q10_stop_reason: 'TEST stop', q11_one_change: 'TEST change' })) {
      expect(r[col(respCols(), k)]).toBe(v);
    }
  });

  it('stores timestamps, a server received_at, duration and no flags for a normal submission', () => {
    h.post(payload());
    const r = rows(T.r, 35)[0];
    expect(r[col(respCols(), 'mode')]).toBe('test');
    expect(r[col(respCols(), 'schema_version')]).toBe('1.0');
    expect(r[col(respCols(), 'received_at')]).toBe(NOW);
    expect(r[col(respCols(), 'duration_seconds')]).toBe(300);
    expect(r[col(respCols(), 'quality_flags')]).toBe('');
  });

  it('flags suspicious timing without discarding the response', () => {
    h.post(payload((x) => { x.submitted_at = '2026-12-11T10:00:10.000Z'; }));
    h.post(payload((x) => { x.started_at = '2020-01-01T00:00:00.000Z'; x.submitted_at = '2020-01-01T00:10:00.000Z'; }));
    h.post(payload((x) => { x.started_at = '2026-12-11T10:05:00.000Z'; x.submitted_at = '2026-12-11T10:00:00.000Z'; }));
    const flags = rows(T.r, 35).map((r) => r[col(respCols(), 'quality_flags')]);
    expect(flags).toEqual(['fast_submit', 'clock_skew', 'bad_duration']);
  });

  it('grows the sheet grid when it runs out of rows', () => {
    h.sheet(T.r).maxRows = 2;
    h.post(payload()); h.post(payload());
    expect(rows(T.r, 35)).toHaveLength(2);
    expect(h.sheet(T.r).maxRows).toBeGreaterThan(2);
  });

  it('responds only with ok/ids, never echoing personal answers', () => {
    const res = h.post(payload((x) => { x.Respondent_Name = 'SECRETNAME'; }));
    expect(JSON.stringify(res)).not.toContain('SECRETNAME');
  });
});

describe('live vs test separation', () => {
  it('rejects live submissions until live collection is switched on, and writes nothing', () => {
    const res = h.post(payload((x) => { x.mode = 'live'; }));
    expect(res).toMatchObject({ ok: false, code: 'closed', retryable: true });
    expect(rows(T.lr, 35)).toHaveLength(0);
    expect(rows(T.r, 35)).toHaveLength(0);
  });

  it('routes live submissions to the live tabs once enabled, leaving TEST tabs untouched', () => {
    h.ctx.enableLiveCollection();
    const res = h.post(payload((x) => { x.mode = 'live'; }));
    expect(res.ok).toBe(true);
    expect(rows(T.lr, 35)).toHaveLength(1);
    expect(rows(T.lc, 8)).toHaveLength(1);
    expect(rows(T.r, 35)).toHaveLength(0);
    expect(rows(T.c, 8)).toHaveLength(0);
    expect(rows(T.lr, 35)[0][col(respCols(), 'mode')]).toBe('live');
  });

  it('the same response_id may exist once in test and once in live (separate tabs)', () => {
    h.ctx.enableLiveCollection();
    const p = payload();
    h.post(p);
    const live = { ...p, mode: 'live' };
    expect(h.post(live).stored.responses).toBe('written');
  });

  it('test collection can be switched off independently', () => {
    h.ctx.disableTestCollection();
    expect(h.post(payload())).toMatchObject({ ok: false, code: 'closed', retryable: true });
  });
});

describe('duplicate protection', () => {
  it('treats a re-sent response as already recorded and adds no rows', () => {
    const p = payload();
    h.post(p);
    const again = h.post(p);
    expect(again).toEqual({ ok: true, response_id: p.response_id, stored: { responses: 'duplicate', contacts: 'duplicate' } });
    expect(rows(T.r, 35)).toHaveLength(1);
    expect(rows(T.c, 8)).toHaveLength(1);
  });

  it('is case-insensitive on the id', () => {
    const p = payload();
    h.post(p);
    expect(h.post({ ...p, response_id: p.response_id.toUpperCase() }).stored.responses).toBe('duplicate');
  });

  it('completes a half-finished earlier attempt instead of losing the contact row', () => {
    const p = payload();
    h.post(p);
    for (let c = 1; c <= 8; c++) h.sheet(T.c).cells.delete(`2,${c}`); // simulate the contacts write having failed entirely
    const res = h.post(p);
    expect(res.stored).toEqual({ responses: 'duplicate', contacts: 'written' });
    expect(rows(T.r, 35)).toHaveLength(1);
    expect(rows(T.c, 8)).toHaveLength(1);
  });

  it('accepts the fallback id format used by older browsers', () => {
    expect(h.post(payload((x) => { x.response_id = 'r-abc123xyz-def456uvw'; })).ok).toBe(true);
  });
});

describe('validation rejects bad input without writing', () => {
  const rejected = (mutate, expectCode = 'invalid') => {
    const res = h.post(payload(mutate));
    expect(res.ok).toBe(false);
    expect(res.code).toBe(expectCode);
    expect(res.retryable).toBe(false);
    expect(rows(T.r, 35)).toHaveLength(0);
    expect(rows(T.c, 8)).toHaveLength(0);
    return res;
  };

  it('rejects empty, non-JSON and oversized bodies', () => {
    expect(h.post('').code).toBe('invalid');
    expect(h.post('not json').code).toBe('invalid');
    expect(h.post('[1,2]').code).toBe('invalid');
    expect(h.post('null').code).toBe('invalid');
    expect(h.post(' '.repeat(40001)).code).toBe('too_large');
    expect(h.ctx.doPost({}).getContent()).toContain('invalid');
  });

  it('rejects unknown or missing top-level fields', () => {
    rejected((x) => { x.extra = 1; });
    rejected((x) => { delete x.started_at; });
    rejected((x) => { delete x.answers; });
  });

  it('rejects wrong schema_version, survey_id and mode', () => {
    rejected((x) => { x.schema_version = '2.0'; });
    rejected((x) => { x.survey_id = 'other'; });
    rejected((x) => { x.mode = 'prod'; });
    rejected((x) => { x.mode = undefined; });
  });

  it('rejects malformed response ids', () => {
    for (const id of ['', 'abc', '../../x', 'x'.repeat(100), 123, null, '<script>']) rejected((x) => { x.response_id = id; });
  });

  it('requires a real name', () => {
    for (const n of ['', '   ', '​​', null, 42, 'x'.repeat(101)]) rejected((x) => { x.Respondent_Name = n; });
    expect(h.post(payload((x) => { x.Respondent_Name = 'x'.repeat(100); })).ok).toBe(true);
  });

  it('rejects bad timestamps', () => {
    for (const t of ['yesterday', '2026-12-11', '2026-13-45T99:99:99Z', 12345, null]) rejected((x) => { x.started_at = t; });
    rejected((x) => { x.submitted_at = '2026-12-11T10:00:00+05:30'; });
  });

  it('rejects unknown, missing and mistyped answers', () => {
    rejected((x) => { x.answers.q99_new = 'x'; });
    rejected((x) => { delete x.answers.q1_frequency; });
    rejected((x) => { x.answers = []; });
    rejected((x) => { x.answers = 'text'; });
    rejected((x) => { x.answers.q11_one_change = 42; });
    rejected((x) => { x.answers.q11_one_change = { a: 1 }; });
    rejected((x) => { x.answers.q1_frequency = ['Several times a week']; });
    rejected((x) => { x.answers.q9_tools = 'WhatsApp messages'; });
  });

  it('rejects a __proto__ key', () => {
    const raw = JSON.stringify(payload()).replace('"answers":{', '"answers":{"__proto__":"x",');
    expect(h.post(raw).code).toBe('invalid');
    expect(rows(T.r, 35)).toHaveLength(0);
  });

  it('requires every required question', () => {
    for (const id of ['q1_frequency', 'q2_activities', 'q3_payment_method', 'q4_split_method', 'q5_after_payment', 'q8_followup', 'q9_tools', 'q10_effectiveness']) {
      rejected((x) => { x.answers[id] = null; });
    }
  });

  it('accepts a response with every optional answer blank (Q6, Q7, Q11, follow-ups)', () => {
    expect(h.post(payload((x) => { x.answers.q6_own_delay_reason = null; x.answers.q7_perceived_delay_reason = null; })).ok).toBe(true);
  });

  it('only allows exact option text for choice questions', () => {
    rejected((x) => { x.answers.q1_frequency = 'Daily'; });
    rejected((x) => { x.answers.q1_frequency = opts('q1_frequency')[0] + ' '; });
    rejected((x) => { x.answers.q6_own_delay_reason = 'I forgot'; }); // missing the full stop
  });

  it('validates multi-select lists', () => {
    rejected((x) => { x.answers.q2_activities = []; });
    rejected((x) => { x.answers.q2_activities = ['Karaoke']; });
    rejected((x) => { x.answers.q2_activities = [opts('q2_activities')[0], opts('q2_activities')[0]]; });
    rejected((x) => { x.answers.q2_activities = [1, 2]; });
    rejected((x) => { x.answers.q9_tools = opts('q9_tools').concat(['Other']); });
    expect(h.post(payload((x) => { x.answers.q2_activities = opts('q2_activities').slice(); })).ok).toBe(true);
  });

  it('enforces the same length limits as the form (200 / 2000)', () => {
    rejected((x) => { x.answers.q2_activities_other = 'a'.repeat(201); });
    rejected((x) => { x.answers.q11_one_change = 'a'.repeat(2001); });
    expect(h.post(payload((x) => { x.answers.q2_activities_other = 'a'.repeat(200); })).ok).toBe(true);
    expect(h.post(payload((x) => { x.answers.q11_one_change = 'a'.repeat(2000); })).ok).toBe(true);
  });

  it('accepts text in any script and emoji, counting characters not bytes', () => {
    const p = payload((x) => { x.answers.q11_one_change = 'ఖర్చులు పంచుకోవడం 😊 मित्र'; x.Respondent_Name = 'తేజస్విని'; });
    expect(h.post(p).ok).toBe(true);
    expect(rows(T.r, 35)[0][col(respCols(), 'q11_one_change')]).toBe('ఖర్చులు పంచుకోవడం 😊 मित्र');
  });
});

describe('interview contact details need explicit consent', () => {
  const rejectedContact = (mutate) => {
    const res = h.post(payload(mutate));
    expect(res).toMatchObject({ ok: false, code: 'invalid' });
    expect(rows(T.c, 8)).toHaveLength(0);
  };
  it('rejects contact details when the answer is No or missing', () => {
    rejectedContact((x) => { x.answers.interview_open = 'No'; x.answers.interview_name = 'TEST'; });
    rejectedContact((x) => { x.answers.interview_open = null; x.answers.interview_contact_details = 'TEST'; });
    rejectedContact((x) => { x.answers.interview_open = 'No'; x.answers.interview_contact_method = 'TEST'; });
  });
  it('accepts Yes with details, and Yes with none', () => {
    expect(h.post(payload((x) => { x.answers.interview_open = 'Yes'; x.answers.interview_contact_details = 'TEST'; })).ok).toBe(true);
    expect(h.post(payload((x) => { x.answers.interview_open = 'Yes'; })).ok).toBe(true);
  });
});

describe('formula-injection and text sanitising', () => {
  it('neutralises text that starts with = + - @ in both tabs and stores it as plain text', () => {
    const p = payload((x) => {
      x.Respondent_Name = '=HYPERLINK("http://example.test","x")';
      Object.assign(x.answers, {
        q11_one_change: '+1+1', q3_self_agreed: '-2+3', q3_self_communication: '@SUM(1)',
        q2_activities_other: '\t=1+1', q8_feeling_asking: '  =cmd|calc',
        interview_open: 'Yes', interview_name: '=1+1', interview_contact_method: '+91', interview_contact_details: '@x',
      });
    });
    expect(h.post(p).ok).toBe(true);
    const r = rows(T.r, 35)[0];
    expect(r[col(respCols(), 'q11_one_change')]).toBe("'+1+1");
    expect(r[col(respCols(), 'q3_self_agreed')]).toBe("'-2+3");
    expect(r[col(respCols(), 'q3_self_communication')]).toBe("'@SUM(1)");
    expect(r[col(respCols(), 'q2_activities_other')]).toBe("'=1+1");
    expect(r[col(respCols(), 'q8_feeling_asking')]).toBe("'=cmd|calc");
    const c = rows(T.c, 8)[0];
    expect(c[col(contCols(), 'Respondent_Name')]).toBe(`'=HYPERLINK("http://example.test","x")`);
    expect(c[col(contCols(), 'interview_name')]).toBe("'=1+1");
    expect(c[col(contCols(), 'interview_contact_method')]).toBe("'+91");
    expect(c[col(contCols(), 'interview_contact_details')]).toBe("'@x");
    // the written cells are formatted as plain text
    const s = h.sheet(T.r);
    expect(s.formats.get(`2,${col(respCols(), 'q11_one_change') + 1}`)).toBe('@');
  });

  it('leaves ordinary text untouched, including = or - in the middle', () => {
    h.post(payload((x) => { x.answers.q11_one_change = 'split 50-50 = fair'; }));
    expect(rows(T.r, 35)[0][col(respCols(), 'q11_one_change')]).toBe('split 50-50 = fair');
  });

  it('removes control characters and text-direction tricks but keeps scripts that need joiners', () => {
    h.post(payload((x) => {
      x.answers.q11_one_change = 'a\u0000b‮c\r\nd​e\u0007f';
      x.answers.q3_self_agreed = 'क्‍ष';
    }));
    const r = rows(T.r, 35)[0];
    expect(r[col(respCols(), 'q11_one_change')]).toBe('abc\ndef');
    expect(r[col(respCols(), 'q3_self_agreed')]).toBe('क्‍ष');
  });

  it('treats whitespace-only optional text as blank', () => {
    h.post(payload((x) => { x.answers.q11_one_change = '   \n  '; }));
    expect(rows(T.r, 35)[0][col(respCols(), 'q11_one_change')]).toBe('');
  });
});

describe('abuse safeguards', () => {
  const unique = (n) => Array.from({ length: n }, () => payload());

  it('limits new responses per minute, then recovers in the next minute', () => {
    h.props.set('RATE_LIMIT_PER_MIN', '3');
    const results = unique(4).map((p) => h.post(p));
    expect(results.map((r) => r.ok)).toEqual([true, true, true, false]);
    expect(results[3]).toMatchObject({ code: 'busy', retryable: true });
    h.setClock('2026-12-11T10:06:30.000Z');
    expect(h.post(payload()).ok).toBe(true);
  });

  it('limits responses per day and resets the next day', () => {
    h.props.set('DAILY_CAP', '2');
    const results = unique(3).map((p) => h.post(p));
    expect(results.map((r) => r.ok)).toEqual([true, true, false]);
    expect(results[2].retryable).toBe(true);
    h.setClock('2026-12-12T00:01:00.000Z');
    expect(h.post(payload()).ok).toBe(true);
    expect([...h.props.keys()].filter((k) => k.startsWith('day:'))).toEqual(['day:test:20261212']);
  });

  it('keeps test and live quotas independent', () => {
    h.ctx.enableLiveCollection();
    h.props.set('DAILY_CAP', '1');
    expect(h.post(payload()).ok).toBe(true);
    expect(h.post(payload()).ok).toBe(false);
    expect(h.post(payload((x) => { x.mode = 'live'; })).ok).toBe(true);
  });

  it('does not count retries of an already-recorded response against the limit', () => {
    h.props.set('RATE_LIMIT_PER_MIN', '1');
    const p = payload();
    expect(h.post(p).ok).toBe(true);
    expect(h.post(p)).toMatchObject({ ok: true });
    expect(h.post(payload())).toMatchObject({ ok: false, code: 'busy' });
  });

  it('does not count rejected requests against the limit', () => {
    h.props.set('RATE_LIMIT_PER_MIN', '1');
    for (let i = 0; i < 5; i++) h.post(payload((x) => { x.mode = 'nope'; }));
    expect(h.post(payload()).ok).toBe(true);
  });

  it('asks the browser to retry later when the lock cannot be obtained', () => {
    const busy = loadScript({ lockFails: true });
    busy.setClock(NOW); busy.setup();
    const res = busy.post(payload());
    expect(res).toMatchObject({ ok: false, code: 'busy', retryable: true });
  });

  it('always releases the lock, even after an error', () => {
    h.sheet(T.r).setCell(1, 9, 'broken');
    h.post(payload());
    expect(h.lockHeld).toBe(false);
    h.post(payload((x) => { x.response_id = randomUUID(); x.mode = 'test'; }));
    expect(h.lockHeld).toBe(false);
  });
});

describe('server-side configuration problems never lose data silently', () => {
  it('reports a header mismatch as retryable and writes nothing', () => {
    h.sheet(T.r).setCell(1, 9, 'renamed');
    const res = h.post(payload());
    expect(res).toMatchObject({ ok: false, code: 'config', retryable: true });
    expect(rows(T.c, 8)).toHaveLength(0);
  });

  it('reports a missing tab the same way', () => {
    h.ss.sheets.delete(T.c);
    expect(h.post(payload())).toMatchObject({ ok: false, code: 'config', retryable: true });
    expect(rows(T.r, 35)).toHaveLength(0);
  });
});

describe('logging', () => {
  it('never writes respondent names or answers to the log, accepted or rejected', () => {
    h.post(payload((x) => { x.Respondent_Name = 'SECRETNAME'; x.answers.q11_one_change = 'SECRETTEXT'; }));
    h.post(payload((x) => { x.Respondent_Name = 'SECRETNAME2'; x.answers.q11_one_change = 'SECRETTEXT2'; x.extra = 'SECRETEXTRA'; }));
    h.post(payload((x) => { x.Respondent_Name = 'SECRETNAME3'; x.answers.q1_frequency = 'SECRETOPTION'; }));
    h.post(payload((x) => { x.Respondent_Name = 'SECRETNAME4'; x.mode = 'live'; }));
    const log = h.logs.join('\n');
    expect(log.length).toBeGreaterThan(0);
    expect(log).not.toMatch(/SECRET/);
  });

  it('sanitises attacker-controlled key names that appear in error messages', () => {
    const res = h.post(payload((x) => { x['<img src=x onerror=alert(1)>'] = 1; }));
    expect(res.message).not.toMatch(/[<>=() ]{2}/);
  });
});

describe('doGet', () => {
  it('answers ping', () => {
    expect(h.get({ action: 'ping' })).toEqual({ ok: true, service: 'evenly-survey' });
  });

  it('check reports whether a response was recorded, per tab, without returning any answers', () => {
    const p = payload();
    expect(h.get({ action: 'check', mode: 'test', response_id: p.response_id })).toMatchObject({ ok: true, recorded: false });
    h.post(p);
    const res = h.get({ action: 'check', mode: 'test', response_id: p.response_id });
    expect(res).toEqual({ ok: true, response_id: p.response_id, recorded: true, stored: { responses: true, contacts: true } });
    expect(h.get({ action: 'check', mode: 'live', response_id: p.response_id }).recorded).toBe(false);
  });

  it('rejects bad check requests and unknown actions', () => {
    expect(h.get({ action: 'check', mode: 'test', response_id: 'nope' }).ok).toBe(false);
    expect(h.get({ action: 'check', mode: 'prod', response_id: randomUUID() }).ok).toBe(false);
    expect(h.get({ action: 'dump' }).ok).toBe(false);
    expect(h.get({}).ok).toBe(false);
  });
});

describe('generated schema stays in sync with the survey', () => {
  it('Schema.gs is exactly what the generator produces from spec.ts', () => {
    const onDisk = fs.readFileSync(path.join(root, 'apps-script', 'Schema.gs'), 'utf8');
    expect(onDisk).toBe(buildSchemaSource());
  });

  it('has every survey field with identical type, required flag and options', () => {
    const fields = loadScript().schema.FIELDS;
    expect(fields.map((f) => f.id)).toEqual(ALL_FIELDS.map((f) => f.id));
    for (const spec of ALL_FIELDS) {
      const f = fields.find((x) => x.id === spec.id);
      // a dropdown ('select') is deliberately exported as ordinary short text without options, so
      // the deployed backend schema does not depend on the dropdown's choices
      expect(f.type).toBe(spec.type === 'select' ? 'shortText' : spec.type);
      expect(f.required).toBe(Boolean(spec.required));
      expect(f.options).toEqual(spec.type === 'select' ? null : (spec.options ?? null));
    }
  });

  it('places each field in exactly one tab; names and contact details never in the research tab', () => {
    const s = loadScript().schema;
    const answerCols = (cols) => cols.filter((c) => ALL_FIELDS.some((f) => f.id === c));
    const both = [...answerCols(s.RESPONSE_COLUMNS), ...answerCols(s.CONTACT_COLUMNS)];
    expect(both.sort()).toEqual(ALL_FIELDS.map((f) => f.id).sort());
    expect(s.RESPONSE_COLUMNS).not.toContain('Respondent_Name');
    expect(s.RESPONSE_COLUMNS.some((c) => c.startsWith('interview_'))).toBe(false);
    expect(s.CONTACT_COLUMNS).toContain('Respondent_Name');
    expect(s.RESPONSE_COLUMNS).toHaveLength(35);
    expect(s.CONTACT_COLUMNS).toHaveLength(8);
  });

  it('server length limits match the limits in the form', () => {
    const fieldInput = fs.readFileSync(path.join(root, 'src/components/FieldInput.tsx'), 'utf8');
    const intro = fs.readFileSync(path.join(root, 'src/components/Intro.tsx'), 'utf8');
    const s = loadScript();
    expect(fieldInput).toContain('maxLength={2000}');
    expect(fieldInput).toContain('maxLength={200}');
    expect(intro).toContain('maxLength={100}');
    expect(s.schema.FIELDS.find((f) => f.type === 'longText').maxLength).toBe(2000);
    expect(s.schema.FIELDS.find((f) => f.type === 'shortText').maxLength).toBe(200);
    expect(s.ctx.LIMITS.NAME).toBe(100);
  });
});
