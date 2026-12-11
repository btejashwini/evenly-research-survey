import { describe, expect, it } from 'vitest';
import {
  ALL_FIELDS,
  CORE_QUESTION_COUNT,
  SCREENS,
  SECTIONS,
  TRANSITIONS,
  transitionAfter,
  questionsInSection,
  sectionPosition,
  type Answers,
} from './spec';
import { formatProblem, missingRequired, prune, resolveField, screenProblems, setAnswer, toggleMulti, visibleFields } from './logic';
import { buildPayload } from './payload';
import { cleanName, firstName, greeting, isValidName } from './respondent';

const screen = (id: string) => SCREENS.find((s) => s.id === id)!;
const ids = (id: string, a: Answers) => visibleFields(screen(id), a).map((f) => f.id);

describe('survey structure', () => {
  it('has the 11 core questions in order, plus the optional interview screen', () => {
    const core = SCREENS.filter((s) => s.questionNumber).map((s) => s.questionNumber);
    expect(core).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(CORE_QUESTION_COUNT).toBe(11);
    expect(SCREENS[SCREENS.length - 1].id).toBe('interview');
  });

  it('groups the 11 core questions into three sections without adding or dropping any', () => {
    expect(SECTIONS.map((s) => s.title)).toEqual([
      'Your group and the outing',
      'When money is owed',
      'Your tools and thoughts',
    ]);
    const perSection = SECTIONS.map((s) => questionsInSection(s.number).map((sc) => sc.questionNumber));
    expect(perSection).toEqual([[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11]]);
    expect(perSection.flat()).toHaveLength(CORE_QUESTION_COUNT);
  });

  it('restarts visible question numbering at 1 within each section', () => {
    const shown = SCREENS.filter((s) => s.questionNumber).map((s) => {
      const p = sectionPosition(s)!;
      return `${s.sectionNumber}:${p.index}/${p.count}`;
    });
    expect(shown).toEqual([
      '1:1/4', '1:2/4', '1:3/4', '1:4/4',
      '2:1/4', '2:2/4', '2:3/4', '2:4/4',
      '3:1/3', '3:2/3', '3:3/3',
    ]);
    expect(sectionPosition(SCREENS[SCREENS.length - 1])).toBeNull(); // interview step is not numbered
  });

  it('has unique field ids and keeps Q6 and Q7 as separate fields', () => {
    const fieldIds = ALL_FIELDS.map((f) => f.id);
    expect(new Set(fieldIds).size).toBe(fieldIds.length);
    expect(fieldIds).toContain('q6_own_delay_reason');
    expect(fieldIds).toContain('q7_perceived_delay_reason');
  });

  it('marks required questions as specified (Q1–Q5, Q8–Q10 required; Q6, Q7, Q11 optional)', () => {
    const main = (id: string) => screen(id).fields[0].required === true;
    for (const q of ['q1', 'q2', 'q3', 'q4', 'q5', 'q8', 'q9', 'q10']) expect(main(q)).toBe(true);
    for (const q of ['q6', 'q7', 'q11']) expect(main(q)).toBe(false);
  });

  it('Q2 offers the 8 specified activities including sports or recreational activity', () => {
    const q2 = screen('q2').fields[0];
    expect(q2.type).toBe('multi');
    expect(q2.required).toBe(true);
    expect(q2.options).toHaveLength(8);
    expect(q2.options![6]).toBe('Sports or recreational activity');
  });

  it('Q6 and Q7 offer the specified options', () => {
    expect(screen('q6').fields[0].options).toHaveLength(10);
    expect(screen('q7').fields[0].options).toHaveLength(10);
    expect(screen('q6').fields[0].options).toContain('I prefer not to say.');
    expect(screen('q7').fields[0].options).toContain("I don't know.");
  });
});

describe('section transition screens', () => {
  it('appear after the last question of each section, in order', () => {
    expect(TRANSITIONS.map((t) => t.afterScreenId)).toEqual(['q4', 'q8', 'q11']);
    expect(TRANSITIONS.map((t) => t.completedSection)).toEqual([1, 2, 3]);
    for (const t of TRANSITIONS) expect(SCREENS.some((s) => s.id === t.afterScreenId)).toBe(true);
    expect(transitionAfter('q3')).toBeUndefined();
  });

  it('preview the next section and use the specified wording', () => {
    expect(TRANSITIONS[0].heading).toBe("Thank you! You're off to a great start.");
    expect(TRANSITIONS[0].next?.label).toBe('UP NEXT · SECTION 2');
    expect(TRANSITIONS[0].next?.title).toBe(SECTIONS[1].title);
    expect(TRANSITIONS[0].button).toBe('Continue to Section 2');
    expect(TRANSITIONS[1].heading).toBe("You're doing great. Thank you!");
    expect(TRANSITIONS[1].next?.label).toBe('UP NEXT · SECTION 3');
    expect(TRANSITIONS[1].next?.title).toBe(SECTIONS[2].title);
    expect(TRANSITIONS[1].button).toBe('Continue to Section 3');
    expect(TRANSITIONS[2].heading).toBe("That's a wrap! Thank you!");
    expect(TRANSITIONS[2].next).toBeUndefined();
    expect(TRANSITIONS[2].closing).toBe('Thank you for being part of my research.');
  });

  it('are not questions: they add no fields to the response schema', () => {
    const fieldIds = new Set(ALL_FIELDS.map((f) => f.id));
    for (const t of TRANSITIONS) {
      expect(fieldIds.has(t.afterScreenId)).toBe(false);
      expect(SCREENS.map((s) => s.id)).not.toContain(`transition-${t.completedSection}`);
    }
    expect(ALL_FIELDS).toHaveLength(31);
  });
});

describe('conditional follow-ups', () => {
  it('Q2 is multi-select and shows the Other text field only when Other is selected', () => {
    expect(ids('q2', { q2_activities: ['Shopping'] })).toEqual(['q2_activities']);
    expect(ids('q2', { q2_activities: ['Shopping', 'Other'] })).toEqual([
      'q2_activities',
      'q2_activities_other',
    ]);
  });

  it('Q3 branches by who paid', () => {
    expect(ids('q3', { q3_payment_method: 'I paid the entire amount.' })).toEqual([
      'q3_payment_method',
      'q3_self_agreed',
      'q3_self_communication',
    ]);
    expect(ids('q3', { q3_payment_method: 'One of my friends paid the entire amount.' })).toEqual([
      'q3_payment_method',
      'q3_other_owed',
      'q3_other_communication',
    ]);
    expect(ids('q3', { q3_payment_method: 'We split the payment among multiple people.' })).toEqual([
      'q3_payment_method',
      'q3_multi_decision',
    ]);
    expect(ids('q3', { q3_payment_method: 'Everyone paid separately.' })).toEqual(['q3_payment_method']);
    expect(ids('q3', { q3_payment_method: "I don't remember." })).toEqual(['q3_payment_method']);
  });

  it('Q5 duration follow-up shows only for delayed or unsettled outcomes', () => {
    expect(ids('q5', { q5_after_payment: 'Everyone paid their share immediately.' })).toHaveLength(1);
    expect(ids('q5', { q5_after_payment: "I don't remember." })).toHaveLength(1);
    for (const o of [
      'People said they would pay later and eventually did.',
      "Some people paid, while others didn't.",
      'Someone had to remind people.',
      'The amount was forgotten or never settled.',
    ]) {
      expect(ids('q5', { q5_after_payment: o })).toContain('q5_settle_time');
    }
  });

  it('Q8 branches by follow-up role', () => {
    expect(ids('q8', { q8_followup: 'Yes, I followed up.' })).toEqual([
      'q8_followup',
      'q8_followup_method',
      'q8_feeling_asking',
    ]);
    expect(ids('q8', { q8_followup: 'Yes, someone followed up with me.' })).toEqual([
      'q8_followup',
      'q8_feeling_reminded',
    ]);
    expect(ids('q8', { q8_followup: 'No one followed up.' })).toEqual([
      'q8_followup',
      'q8_unsettled_outcome',
    ]);
    expect(ids('q8', { q8_followup: 'Someone else followed up with another friend.' })).toEqual(['q8_followup']);
  });

  it('Q10 stop-reason is nested under "Yes"', () => {
    expect(ids('q10', { q10_effectiveness: 'They work very well.' })).toEqual([
      'q10_effectiveness',
      'q10_stopped_tool',
    ]);
    expect(ids('q10', { q10_stopped_tool: 'Yes' })).toContain('q10_stop_reason');
    expect(ids('q10', { q10_stopped_tool: 'No' })).not.toContain('q10_stop_reason');
  });

  it('interview details appear only when the respondent says Yes', () => {
    expect(ids('interview', { interview_open: 'No' })).toEqual(['interview_open']);
    expect(ids('interview', {})).toEqual(['interview_open']);
    // Yes shows the contact method; the details box appears once a method is chosen.
    expect(ids('interview', { interview_open: 'Yes' })).toEqual(['interview_open', 'interview_contact_method']);
    expect(ids('interview', { interview_open: 'Yes', interview_contact_method: 'Email' })).toEqual([
      'interview_open',
      'interview_contact_method',
      'interview_contact_details',
    ]);
  });

  it('never asks for a second name: interview_name is retired and always hidden', () => {
    for (const a of [{}, { interview_open: 'Yes' }, { interview_open: 'Yes', interview_contact_method: 'Other' }] as Answers[]) {
      expect(ids('interview', a)).not.toContain('interview_name');
    }
    // the key stays in the response format (always empty) so the deployed backend schema is unchanged
    expect(ALL_FIELDS.map((f) => f.id)).toContain('interview_name');
  });
});

describe('optional follow-up: contact method and contact details', () => {
  const METHODS = ['WhatsApp', 'Phone call', 'Email', 'Instagram DM', 'Other'];
  const method = ALL_FIELDS.find((f) => f.id === 'interview_contact_method')!;
  const details = ALL_FIELDS.find((f) => f.id === 'interview_contact_details')!;

  it('contact method is a dropdown with exactly the five options, in order', () => {
    expect(method.type).toBe('select');
    expect(method.options).toEqual(METHODS);
  });

  it.each([
    ['WhatsApp', 'WhatsApp number', 'tel', 'phone'],
    ['Phone call', 'Phone number', 'tel', 'phone'],
    ['Email', 'Email address', 'email', 'email'],
    ['Instagram DM', 'Instagram username', 'text', 'handle'],
    ['Other', 'Contact details', 'text', 'other'],
  ])('%s -> label "%s", %s input', (m, label, inputType, kind) => {
    const a = { interview_open: 'Yes', interview_contact_method: m } as Answers;
    const v = resolveField(details, a);
    expect(v.label).toBe(label);
    expect(v.inputType).toBe(inputType);
    expect(v.kind).toBe(kind);
    expect(v.placeholder.length).toBeGreaterThan(0);
  });

  it('contact method and details are optional: nothing blocks Continue', () => {
    expect(method.required).toBeFalsy();
    expect(details.required).toBeFalsy();
    for (const a of [{ interview_open: 'No' }, { interview_open: 'Yes' }, { interview_open: 'Yes', interview_contact_method: 'Email' }] as Answers[]) {
      expect(screenProblems(screen('interview'), a)).toEqual({});
    }
  });

  it('No hides and removes every contact field', () => {
    let a: Answers = {};
    a = setAnswer(a, 'interview_open', 'Yes');
    a = setAnswer(a, 'interview_contact_method', 'WhatsApp');
    a = setAnswer(a, 'interview_contact_details', '+91 98765 43210');
    a = setAnswer(a, 'interview_open', 'No');
    expect(a).toEqual({ interview_open: 'No' });
    expect(ids('interview', a)).toEqual(['interview_open']);
  });

  it('clearing the method hides the details and drops what was typed', () => {
    let a: Answers = { interview_open: 'Yes', interview_contact_method: 'Email', interview_contact_details: 'a@b.co' };
    a = setAnswer(a, 'interview_contact_method', undefined);
    expect(a).toEqual({ interview_open: 'Yes' });
  });

  it('switching between kinds clears the stale value; WhatsApp <-> Phone call keeps the number', () => {
    let a: Answers = { interview_open: 'Yes', interview_contact_method: 'WhatsApp', interview_contact_details: '+91 98765 43210' };
    a = setAnswer(a, 'interview_contact_method', 'Phone call');
    expect(a.interview_contact_details).toBe('+91 98765 43210');
    a = setAnswer(a, 'interview_contact_method', 'Email');
    expect(a.interview_contact_details).toBeUndefined();
    a = setAnswer(a, 'interview_contact_details', 'teju@example.com');
    a = setAnswer(a, 'interview_contact_method', 'Instagram DM');
    expect(a.interview_contact_details).toBeUndefined();
  });

  it('format checks only apply to typed values; blank is always fine', () => {
    const base = { interview_open: 'Yes' };
    const check = (m: string, v: string | undefined) =>
      formatProblem(details, { ...base, interview_contact_method: m, ...(v === undefined ? {} : { interview_contact_details: v }) } as Answers);
    for (const m of METHODS) {
      expect(check(m, undefined)).toBeNull();
      expect(check(m, '')).toBeNull();
      expect(check(m, '   ')).toBeNull();
    }
    expect(check('Email', 'teju@example.com')).toBeNull();
    expect(check('Email', ' teju@example.com ')).toBeNull();
    expect(check('Email', 'teju@')).toMatch(/valid email/);
    expect(check('Email', 'not an email')).toMatch(/valid email/);
    for (const m of ['WhatsApp', 'Phone call']) {
      expect(check(m, '+91 98765 43210')).toBeNull();
      expect(check(m, '(022) 2345-6789')).toBeNull();
      expect(check(m, '9876543210')).toBeNull();
      expect(check(m, '12345')).toMatch(/valid phone/);
      expect(check(m, 'call me')).toMatch(/valid phone/);
    }
    expect(check('Instagram DM', '@teju.b')).toBeNull();
    expect(check('Other', 'Telegram: @teju, evenings')).toBeNull();
  });

  it('a badly formed value blocks Continue with a message on the details field only', () => {
    const a = { interview_open: 'Yes', interview_contact_method: 'Email', interview_contact_details: 'nope' } as Answers;
    expect(Object.keys(screenProblems(screen('interview'), a))).toEqual(['interview_contact_details']);
  });
});

describe('answer changes remove irrelevant follow-up answers', () => {
  it('changing Q3 clears the previous branch', () => {
    let a: Answers = {};
    a = setAnswer(a, 'q3_payment_method', 'I paid the entire amount.');
    a = setAnswer(a, 'q3_self_agreed', 'Yes');
    a = setAnswer(a, 'q3_self_communication', 'Group chat');
    a = setAnswer(a, 'q3_payment_method', 'We split the payment among multiple people.');
    expect(a).toEqual({ q3_payment_method: 'We split the payment among multiple people.' });
  });

  it('deselecting Other in Q2 removes its text', () => {
    let a: Answers = {};
    a = setAnswer(a, 'q2_activities', ['Shopping', 'Other']);
    a = setAnswer(a, 'q2_activities_other', 'Bowling');
    a = setAnswer(a, 'q2_activities', ['Shopping']);
    expect(a).toEqual({ q2_activities: ['Shopping'] });
  });

  it('clears nested follow-ups (Q10 reason when "Yes" changes to "No")', () => {
    let a: Answers = {};
    a = setAnswer(a, 'q10_stopped_tool', 'Yes');
    a = setAnswer(a, 'q10_stop_reason', 'Too much effort');
    a = setAnswer(a, 'q10_stopped_tool', 'No');
    expect(a.q10_stop_reason).toBeUndefined();
  });

  it('clears interview details when switching Yes → No, and keeps unrelated answers', () => {
    let a: Answers = { q1_frequency: 'About once a week' };
    a = setAnswer(a, 'interview_open', 'Yes');
    a = setAnswer(a, 'interview_contact_method', 'Email');
    a = setAnswer(a, 'interview_contact_details', 'test@example.com');
    a = setAnswer(a, 'interview_open', 'No');
    expect(a).toEqual({ q1_frequency: 'About once a week', interview_open: 'No' });
  });

  it('prune is idempotent', () => {
    const a: Answers = { q2_activities: ['Shopping'], q2_activities_other: 'stale' };
    expect(prune(a)).toEqual({ q2_activities: ['Shopping'] });
    expect(prune(prune(a))).toEqual({ q2_activities: ['Shopping'] });
  });

  it('keeps Q6 and Q7 independent when one changes', () => {
    let a: Answers = {};
    a = setAnswer(a, 'q6_own_delay_reason', 'I forgot.');
    a = setAnswer(a, 'q7_perceived_delay_reason', 'They are busy.');
    a = setAnswer(a, 'q6_own_delay_reason', undefined);
    expect(a).toEqual({ q7_perceived_delay_reason: 'They are busy.' });
  });
});

describe('validation', () => {
  it('requires the main question but not optional follow-ups', () => {
    expect(missingRequired(screen('q3'), {}).map((f) => f.id)).toEqual(['q3_payment_method']);
    expect(
      missingRequired(screen('q3'), { q3_payment_method: 'I paid the entire amount.' }),
    ).toEqual([]);
  });

  it('treats whitespace-only text and empty multi-select as unanswered', () => {
    expect(missingRequired(screen('q9'), { q9_tools: [] })).toHaveLength(1);
    expect(missingRequired(screen('q1'), { q1_frequency: '   ' })).toHaveLength(1);
  });

  it('optional screens never block', () => {
    for (const id of ['q6', 'q7', 'q11', 'interview']) expect(missingRequired(screen(id), {})).toEqual([]);
  });
});

describe('multi-choice', () => {
  const none = "We don't use any specific tool";
  it('toggles options and treats the "no tool" option as exclusive', () => {
    let v: string[] = [];
    v = toggleMulti(v, 'WhatsApp messages', none);
    v = toggleMulti(v, 'Other', none);
    expect(v).toEqual(['WhatsApp messages', 'Other']);
    v = toggleMulti(v, none, none);
    expect(v).toEqual([none]);
    v = toggleMulti(v, 'Other', none);
    expect(v).toEqual(['Other']);
    v = toggleMulti(v, 'Other', none);
    expect(v).toEqual([]);
  });
});

describe('respondent name', () => {
  it('rejects empty and whitespace-only names, accepts real ones', () => {
    for (const bad of ['', ' ', '   ', '\t\n']) expect(isValidName(bad)).toBe(false);
    expect(isValidName('Teju')).toBe(true);
  });

  it('trims leading and trailing whitespace only', () => {
    expect(cleanName('  Teju  Sharma \n')).toBe('Teju  Sharma');
  });

  it('greets with the first name', () => {
    expect(firstName('  Teju Sharma ')).toBe('Teju');
    expect(greeting('Teju')).toBe('Welcome, Teju!');
    expect(greeting('  Mary Ann Lee ')).toBe('Welcome, Mary!');
  });
});

describe('response payload', () => {
  const meta = { mode: 'test' as const, responseId: 'id-1', respondentName: '  Teju Sharma  ', startedAt: '2026-01-01T00:00:00.000Z', submittedAt: null };

  it('contains every field key, with null for hidden or blank fields', () => {
    const p = buildPayload({ q1_frequency: 'About once a week', q11_one_change: '   ' }, meta);
    expect(Object.keys(p.answers)).toEqual(ALL_FIELDS.map((f) => f.id));
    expect(p.answers.q1_frequency).toBe('About once a week');
    expect(p.answers.q11_one_change).toBeNull();
    expect(p.answers.q3_self_agreed).toBeNull();
    expect(p.mode).toBe('test');
    expect(buildPayload({}, { ...meta, mode: 'live' }).mode).toBe('live');
  });

  it('stores the trimmed name only in Respondent_Name; the retired interview_name stays empty', () => {
    const p = buildPayload(
      { interview_open: 'Yes', interview_contact_method: 'Email', interview_contact_details: ' teju@example.com ', interview_name: 'Someone Else' },
      meta,
    );
    expect(p.Respondent_Name).toBe('Teju Sharma');
    expect(p.answers.interview_name).toBeNull();
    expect(p.answers.interview_contact_method).toBe('Email');
    expect(p.answers.interview_contact_details).toBe('teju@example.com');
    expect(Object.keys(p.answers)).not.toContain('Respondent_Name');
  });

  it('with No (or no answer) every contact field is null', () => {
    for (const a of [{ interview_open: 'No', interview_contact_method: 'Email', interview_contact_details: 'x@y.co' }, {}] as Answers[]) {
      const p = buildPayload(a, meta);
      expect([p.answers.interview_name, p.answers.interview_contact_method, p.answers.interview_contact_details]).toEqual([null, null, null]);
    }
  });

  it('never includes answers for hidden fields, even if stale values exist', () => {
    const p = buildPayload({ q2_activities: ['Shopping'], q2_activities_other: 'stale' }, meta);
    expect(p.answers.q2_activities_other).toBeNull();
    expect(p.answers.q2_activities).toEqual(['Shopping']);
  });

  it('stores multi-choice as an array and trims text', () => {
    const p = buildPayload({ q9_tools: ['Other'], q11_one_change: '  hi  ' }, meta);
    expect(p.answers.q9_tools).toEqual(['Other']);
    expect(p.answers.q11_one_change).toBe('hi');
  });
});
