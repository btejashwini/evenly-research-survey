// Survey definition. Wording and order follow the "Evenly — Final User Research
// Survey Specification". Edit questions here; the UI is driven entirely by this file.

export type AnswerValue = string | string[];
export type Answers = Record<string, AnswerValue>;
export type FieldType = 'single' | 'multi' | 'longText' | 'shortText' | 'select';

export interface Field {
  /** Stable key used in the response payload (and later, sheet columns). */
  id: string;
  label: string;
  type: FieldType;
  options?: string[];
  required?: boolean;
  /** Field is only shown (and kept) while this returns true. */
  showIf?: (a: Answers) => boolean;
  placeholder?: string;
  /** Multi-choice only: choosing this option clears all others (and vice versa). */
  exclusiveOption?: string;
  /**
   * Short-text field whose label, placeholder, keyboard and format check follow another answer
   * (used for the interview contact details, which depend on the chosen contact method).
   */
  variants?: FieldVariants;
}

export type ContactKind = 'phone' | 'email' | 'handle' | 'other';

export interface FieldVariant {
  label: string;
  placeholder: string;
  inputType: 'text' | 'email' | 'tel';
  inputMode?: 'text' | 'email' | 'tel';
  /** Light format check applied only when something has been typed. */
  kind: ContactKind;
}

export interface FieldVariants {
  dependsOn: string;
  byValue: Record<string, FieldVariant>;
}

export interface Screen {
  id: string;
  sectionNumber?: number;
  sectionTitle: string;
  /** Core question number (1–11). Absent for the optional interview screen. */
  questionNumber?: number;
  /** First field is the main question; the rest are conditional follow-ups. */
  fields: Field[];
  note?: string;
}

const eq =
  (id: string, ...values: string[]) =>
  (a: Answers) =>
    typeof a[id] === 'string' && values.includes(a[id] as string);

const includes =
  (id: string, value: string) =>
  (a: Answers) =>
    Array.isArray(a[id]) && (a[id] as string[]).includes(value);

const OTHER_TEXT = 'Please tell us more (optional)';

// ---- Optional follow-up: contact method and matching contact details -------

const CONTACT_METHODS = ['WhatsApp', 'Phone call', 'Email', 'Instagram DM', 'Other'];

const CONTACT_VARIANTS: Record<string, FieldVariant> = {
  WhatsApp: { label: 'WhatsApp number', placeholder: 'e.g. +91 98765 43210', inputType: 'tel', inputMode: 'tel', kind: 'phone' },
  'Phone call': { label: 'Phone number', placeholder: 'e.g. +91 98765 43210', inputType: 'tel', inputMode: 'tel', kind: 'phone' },
  Email: { label: 'Email address', placeholder: 'name@example.com', inputType: 'email', inputMode: 'email', kind: 'email' },
  'Instagram DM': { label: 'Instagram username', placeholder: '@yourusername', inputType: 'text', kind: 'handle' },
  Other: { label: 'Contact details', placeholder: 'How should we reach you?', inputType: 'text', kind: 'other' },
};

// ---- Intro / consent / thank-you copy -----------------------------------

export const INTRO = {
  title: "Let's talk about splitting the bill.",
  paragraphs: [
    "Think about how you and your friends handle money when you go out together. We're interested in your real experiences. There are no right or wrong answers.",
  ],
  overviewHeading: 'A little about the survey',
  duration: 'Duration: Approximately 5–7 minutes.',
  supportingNote: 'Take your time. You can go back to previous questions and change your answers.',
  button: 'Start survey',
  privacy:
    'Your responses will be used for product research for an academic capstone project. Please do not share bank credentials, UPI PINs or other sensitive financial information. Your research responses and, if you choose to provide them, your name and interview contact details are stored in Google Sheets and analyzed for research purposes. Your name and contact details are kept separately from your answers, linked only by a response ID. Providing contact details for a follow-up interview is entirely optional.',
};

/** The three sections shown on the welcome screen and in the progress header. */
export const SECTIONS = [
  {
    number: 1,
    title: 'Your group and the outing',
    description: 'Understanding how expenses are shared.',
  },
  {
    number: 2,
    title: 'When money is owed',
    description: 'Understanding payments and follow-ups.',
  },
  {
    number: 3,
    title: 'Your tools and thoughts',
    description: 'Exploring what works and what could improve.',
  },
] as const;

export const THANKS = {
  title: 'Thank you for sharing your experience!',
  paragraphs: [
    'Every friend group has its own way of handling shared expenses. Your experience helps us understand what really happens beyond the bill.',
    'Thank you for helping us with our research.',
  ],
};

export const INTERVIEW_NOTE =
  'Giving contact details is optional. They will only be used for research follow-up.';

// ---- Questions ------------------------------------------------------------

const Q3_SELF = 'I paid the entire amount.';
const Q3_OTHER_PAID = [
  'One of my friends paid the entire amount.',
  'Someone else handled the payment.',
];
const Q3_MULTI = 'We split the payment among multiple people.';

const Q5_DELAYED = [
  'People said they would pay later and eventually did.',
  "Some people paid, while others didn't.",
  'Someone had to remind people.',
  'The amount was forgotten or never settled.',
];

export const SCREENS: Screen[] = [
  // SECTION 1 — YOUR FRIEND GROUP
  {
    id: 'q1',
    sectionNumber: 1,
    sectionTitle: 'Your group and the outing',
    questionNumber: 1,
    fields: [
      {
        id: 'q1_frequency',
        type: 'single',
        required: true,
        label: 'How often do you and your friends share expenses when you go out?',
        options: [
          'Several times a week',
          'About once a week',
          'Two or three times a month',
          'About once a month',
          'Less often',
        ],
      },
    ],
  },
  {
    id: 'q2',
    sectionNumber: 1,
    sectionTitle: 'Your group and the outing',
    questionNumber: 2,
    note: 'Select all that apply.',
    fields: [
      {
        id: 'q2_activities',
        type: 'multi',
        required: true,
        label:
          'Think about the most recent occasion when you shared expenses with friends. What activities were part of that occasion?',
        options: [
          'Restaurant or cafe',
          'Movies or entertainment',
          'Shopping',
          'Weekend outing',
          'Travel or day trip',
          'Party or celebration',
          'Sports or recreational activity',
          'Other',
        ],
      },
      {
        id: 'q2_activities_other',
        type: 'shortText',
        label: OTHER_TEXT,
        showIf: includes('q2_activities', 'Other'),
      },
    ],
  },

  // SECTION 2 — REWIND THAT EXPERIENCE
  {
    id: 'q3',
    sectionNumber: 1,
    sectionTitle: 'Your group and the outing',
    questionNumber: 3,
    fields: [
      {
        id: 'q3_payment_method',
        type: 'single',
        required: true,
        label: 'Thinking about that specific occasion, how was the bill paid?',
        options: [
          Q3_SELF,
          ...Q3_OTHER_PAID.slice(0, 1),
          Q3_MULTI,
          'Everyone paid separately.',
          Q3_OTHER_PAID[1],
          "I don't remember.",
        ],
      },
      {
        id: 'q3_self_agreed',
        type: 'longText',
        label: 'Did everyone agree on how much they owed?',
        showIf: eq('q3_payment_method', Q3_SELF),
      },
      {
        id: 'q3_self_communication',
        type: 'longText',
        label: "How did you communicate each person's share?",
        showIf: eq('q3_payment_method', Q3_SELF),
      },
      {
        id: 'q3_other_owed',
        type: 'longText',
        label: 'Did you owe them money afterwards?',
        showIf: eq('q3_payment_method', ...Q3_OTHER_PAID),
      },
      {
        id: 'q3_other_communication',
        type: 'longText',
        label: 'How was your share communicated to you?',
        showIf: eq('q3_payment_method', ...Q3_OTHER_PAID),
      },
      {
        id: 'q3_multi_decision',
        type: 'longText',
        label: 'How did your group decide who would pay for what?',
        showIf: eq('q3_payment_method', Q3_MULTI),
      },
    ],
  },
  {
    id: 'q4',
    sectionNumber: 1,
    sectionTitle: 'Your group and the outing',
    questionNumber: 4,
    fields: [
      {
        id: 'q4_split_method',
        type: 'single',
        required: true,
        label: 'How did your group decide how much each person should pay?',
        options: [
          'Equal split among everyone.',
          'Each person paid for what they ordered.',
          "One person calculated everyone's share.",
          'We used an app.',
          'We worked it out through messages.',
          "We didn't calculate it clearly.",
          'Other.',
          "I don't remember.",
        ],
      },
      {
        id: 'q4_amount_clarity',
        type: 'single',
        label: 'Was the final amount clear to everyone?',
        options: ['Yes, completely.', 'Mostly.', 'Somewhat.', 'No.', "I don't remember."],
      },
    ],
  },

  // SECTION 3 — AFTER THE BILL
  {
    id: 'q5',
    sectionNumber: 2,
    sectionTitle: 'When money is owed',
    questionNumber: 5,
    fields: [
      {
        id: 'q5_after_payment',
        type: 'single',
        required: true,
        label: 'What happened after the payment was made?',
        options: [
          'Everyone paid their share immediately.',
          ...Q5_DELAYED.slice(0, 1),
          Q5_DELAYED[1],
          Q5_DELAYED[2],
          Q5_DELAYED[3],
          "I don't remember.",
        ],
      },
      {
        id: 'q5_settle_time',
        type: 'single',
        label: 'Approximately how long did it take for the money to be settled?',
        options: [
          'Within a day',
          '2–3 days',
          '4–7 days',
          'More than a week',
          'It is still unsettled',
          "I don't remember",
        ],
        showIf: eq('q5_after_payment', ...Q5_DELAYED),
      },
    ],
  },
  {
    id: 'q6',
    sectionNumber: 2,
    sectionTitle: 'When money is owed',
    questionNumber: 6,
    fields: [
      {
        id: 'q6_own_delay_reason',
        type: 'single',
        label:
          "Think about a time you owed a friend money after an outing but didn't pay immediately. What was the main reason you delayed?",
        options: [
          'I forgot.',
          "I was busy and didn't get around to it.",
          "I didn't know the exact amount.",
          'I intended to pay later.',
          'I was waiting for someone else to settle first.',
          "I didn't have the money available at that moment.",
          'I felt awkward about the situation.',
          'Other.',
          "I've never delayed a payment.",
          'I prefer not to say.',
        ],
      },
      {
        id: 'q6_own_delay_reason_other',
        type: 'shortText',
        label: OTHER_TEXT,
        showIf: eq('q6_own_delay_reason', 'Other.'),
      },
    ],
  },
  {
    id: 'q7',
    sectionNumber: 2,
    sectionTitle: 'When money is owed',
    questionNumber: 7,
    fields: [
      {
        id: 'q7_perceived_delay_reason',
        type: 'single',
        label:
          'When someone in your friend group delays paying back money, what do you think is usually the reason?',
        options: [
          'They forget.',
          'They are busy.',
          "They don't know the exact amount.",
          'They intend to pay later.',
          'They are waiting for someone else.',
          "They don't have the money available.",
          'They feel awkward about it.',
          'Other.',
          "I haven't experienced this.",
          "I don't know.",
        ],
      },
      {
        id: 'q7_perceived_delay_reason_other',
        type: 'shortText',
        label: OTHER_TEXT,
        showIf: eq('q7_perceived_delay_reason', 'Other.'),
      },
    ],
  },

  // SECTION 4 — FOLLOW-UPS AND EMOTIONS
  {
    id: 'q8',
    sectionNumber: 2,
    sectionTitle: 'When money is owed',
    questionNumber: 8,
    fields: [
      {
        id: 'q8_followup',
        type: 'single',
        required: true,
        label: 'Did anyone have to follow up with someone about the money?',
        options: [
          'Yes, I followed up.',
          'Yes, someone followed up with me.',
          'Someone else followed up with another friend.',
          'No one followed up.',
          "I don't remember.",
        ],
      },
      {
        id: 'q8_followup_method',
        type: 'single',
        label: 'How did you follow up?',
        options: [
          'Direct message',
          'WhatsApp group',
          'Phone call',
          'In person',
          'Through an app reminder',
          'Other',
        ],
        showIf: eq('q8_followup', 'Yes, I followed up.'),
      },
      {
        id: 'q8_feeling_asking',
        type: 'longText',
        label: 'How did you feel about having to ask?',
        showIf: eq('q8_followup', 'Yes, I followed up.'),
      },
      {
        id: 'q8_feeling_reminded',
        type: 'longText',
        label: 'How did you feel when someone reminded you?',
        showIf: eq('q8_followup', 'Yes, someone followed up with me.'),
      },
      {
        id: 'q8_unsettled_outcome',
        type: 'longText',
        label: 'What do you think happened to the unsettled amount?',
        showIf: eq('q8_followup', 'No one followed up.'),
      },
    ],
  },

  // SECTION 5 — CURRENT TOOLS
  {
    id: 'q9',
    sectionNumber: 3,
    sectionTitle: 'Your tools and thoughts',
    questionNumber: 9,
    note: 'Select all that apply.',
    fields: [
      {
        id: 'q9_tools',
        type: 'multi',
        required: true,
        label: 'What do you or your friends currently use to manage shared expenses?',
        options: [
          'UPI apps such as Google Pay or PhonePe',
          'Splitwise or another expense-splitting app',
          'WhatsApp messages',
          'Notes or spreadsheets',
          'Mental calculations or memory',
          "We don't use any specific tool",
          'Other',
        ],
        exclusiveOption: "We don't use any specific tool",
      },
    ],
  },
  {
    id: 'q10',
    sectionNumber: 3,
    sectionTitle: 'Your tools and thoughts',
    questionNumber: 10,
    fields: [
      {
        id: 'q10_effectiveness',
        type: 'single',
        required: true,
        label: 'How well do the tools or methods your group uses work in practice?',
        options: [
          'They work very well.',
          'They work most of the time.',
          'They help, but we still have unresolved amounts.',
          'We tried them but stopped.',
          "We don't use any tools or specific methods.",
          "I don't know.",
        ],
      },
      {
        id: 'q10_stopped_tool',
        type: 'single',
        label: 'Have you ever stopped using an expense-splitting app or another tool?',
        options: ['Yes', 'No', 'Never tried one'],
      },
      {
        id: 'q10_stop_reason',
        type: 'longText',
        label: 'What made you stop using it?',
        showIf: eq('q10_stopped_tool', 'Yes'),
      },
    ],
  },

  // SECTION 6 — WHAT COULD BE BETTER?
  {
    id: 'q11',
    sectionNumber: 3,
    sectionTitle: 'Your tools and thoughts',
    questionNumber: 11,
    fields: [
      {
        id: 'q11_one_change',
        type: 'longText',
        label:
          'If you could change one thing about how your friends handle shared expenses, what would it be?',
      },
    ],
  },

  // OPTIONAL INTERVIEW CONSENT
  {
    id: 'interview',
    sectionTitle: 'Optional follow-up',
    note: INTERVIEW_NOTE,
    fields: [
      {
        id: 'interview_open',
        type: 'single',
        label:
          'Would you be open to a short follow-up conversation to help us understand your experience better?',
        options: ['Yes', 'No'],
      },
      {
        // Retired: the respondent's name is already collected on the welcome screen
        // (Respondent_Name). The key stays in the response format, always empty and never shown,
        // so the existing Google Sheet columns and the deployed Apps Script keep working unchanged.
        id: 'interview_name',
        type: 'shortText',
        label: 'Name',
        showIf: () => false,
      },
      {
        id: 'interview_contact_method',
        type: 'select',
        label: 'Preferred contact method',
        options: CONTACT_METHODS,
        showIf: eq('interview_open', 'Yes'),
      },
      {
        id: 'interview_contact_details',
        type: 'shortText',
        label: 'Contact details',
        // Shown once a method is chosen, because its label and keyboard depend on it.
        showIf: (a) => eq('interview_open', 'Yes')(a) && eq('interview_contact_method', ...CONTACT_METHODS)(a),
        variants: { dependsOn: 'interview_contact_method', byValue: CONTACT_VARIANTS },
      },
    ],
  },
];

// ---- Section transition screens ------------------------------------------
// Shown after the last question of a section. They are not questions: they
// collect nothing and never appear in the response payload.

export interface Transition {
  /** Screen id after which this transition is shown. */
  afterScreenId: string;
  completedSection: number;
  heading: string;
  message: string;
  /** Preview of the next section (absent on the closing screen). */
  next?: { label: string; title: string; description: string };
  closing?: string;
  button: string;
}

export const TRANSITIONS: Transition[] = [
  {
    afterScreenId: 'q4',
    completedSection: 1,
    heading: "Thank you! You're off to a great start.",
    message:
      "You've completed the first section. We now have a better understanding of how you and your friends share expenses.",
    next: {
      label: 'UP NEXT · SECTION 2',
      title: 'When money is owed',
      description:
        "In this section, we'd like to understand what happens when someone owes a friend money, why payments sometimes get delayed, and how people handle follow-ups.",
    },
    button: 'Continue to Section 2',
  },
  {
    afterScreenId: 'q8',
    completedSection: 2,
    heading: "You're doing great. Thank you!",
    message:
      "You've helped us understand the different experiences people have when settling shared expenses.",
    next: {
      label: 'UP NEXT · SECTION 3',
      title: 'Your tools and thoughts',
      description:
        "In this final section, let's explore what you currently use to manage shared expenses, what works well, and what you wish could be better.",
    },
    button: 'Continue to Section 3',
  },
  {
    afterScreenId: 'q11',
    completedSection: 3,
    heading: "That's a wrap! Thank you!",
    message:
      "You've made it to the end! Your experiences and thoughts will help me understand how friends navigate shared expenses.",
    closing: 'Thank you for being part of my research.',
    button: 'Continue',
  },
];

export const transitionAfter = (screenId: string): Transition | undefined =>
  TRANSITIONS.find((t) => t.afterScreenId === screenId);

/** Core questions (excludes the optional interview step) in one section. */
export const questionsInSection = (sectionNumber: number): Screen[] =>
  SCREENS.filter((sc) => sc.sectionNumber === sectionNumber && sc.questionNumber);

/** Position of a core question within its section, e.g. { index: 2, count: 4 }. */
export function sectionPosition(screen: Screen): { index: number; count: number } | null {
  if (!screen.sectionNumber || !screen.questionNumber) return null;
  const list = questionsInSection(screen.sectionNumber);
  return { index: list.findIndex((sc) => sc.id === screen.id) + 1, count: list.length };
}

export const ALL_FIELDS: Field[] = SCREENS.flatMap((s) => s.fields);
export const CORE_QUESTION_COUNT = SCREENS.filter((s) => s.questionNumber).length;
