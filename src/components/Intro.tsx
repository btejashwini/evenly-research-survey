import { useRef, useState, type FormEvent } from 'react';
import { INTRO, SECTIONS, questionsInSection } from '../survey/spec';
import { greeting, isValidName } from '../survey/respondent';
import StoredResponses from './StoredResponses';
import { config } from '../config';

interface Props {
  hasProgress: boolean;
  name: string;
  onNameChange: (name: string) => void;
  onStart: () => void;
  onStartOver: () => void;
  /** Live mode: an unfinished survey exists on this device; ask before showing anything of it. */
  resumeGate: boolean;
  onResume: () => void;
}

export default function Intro({ hasProgress, name, onNameChange, onStart, onStartOver, resumeGate, onResume }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState(false);
  // The greeting appears once the name has been entered (on leaving the field),
  // or straight away when a saved name is restored.
  const [greeted, setGreeted] = useState(() => isValidName(name));

  const handleChange = (value: string) => {
    onNameChange(value);
    if (isValidName(value)) setError(false);
    else setGreeted(false);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!isValidName(name)) {
      setError(true);
      inputRef.current?.focus();
      return;
    }
    onStart();
  };

  if (resumeGate) {
    // Deliberately shows nothing from the saved draft (no name, no answers): the device may be shared.
    return (
      <main className="card intro" data-testid="resume-gate">
        <h1>{INTRO.title}</h1>
        <p>An unfinished survey was found on this device.</p>
        <p className="note">If it isn’t yours, please start a new one.</p>
        <div className="actions-stack">
          <button type="button" className="btn btn-primary" onClick={onResume} data-testid="resume-continue">
            Continue my survey
          </button>
          <button type="button" className="btn btn-secondary" onClick={onStartOver} data-testid="resume-new">
            Start a new survey
          </button>
        </div>
      </main>
    );
  }

  return (
    <>
      <main className="card intro">
        <h1>{INTRO.title}</h1>
        {INTRO.paragraphs.map((p) => (
          <p key={p}>{p}</p>
        ))}

        <section className="overview" aria-labelledby="overview-heading">
          <h2 id="overview-heading">{INTRO.overviewHeading}</h2>
          <ol className="sections">
            {SECTIONS.map((sec) => {
              const count = questionsInSection(sec.number).length;
              return (
                <li key={sec.number} className="section-item" data-testid={`overview-section-${sec.number}`}>
                  <span className="section-badge" aria-hidden="true">
                    {sec.number}
                  </span>
                  <div className="section-body">
                    <p className="section-title">
                      <span className="visually-hidden">Section {sec.number}: </span>
                      {sec.title}
                    </p>
                    <p className="section-desc">
                      <span className="section-count">
                        {count} {count === 1 ? 'question' : 'questions'}
                      </span>
                      {sec.description}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="time">{INTRO.duration}</p>
          <p className="note-soft">{INTRO.supportingNote}</p>
        </section>

        <aside className="privacy" aria-label="Privacy and consent">
          <h2>Before you start</h2>
          <p>{INTRO.privacy}</p>
        </aside>

        <form onSubmit={handleSubmit} noValidate>
          <div className="field field-main">
            <label className="sub-label" htmlFor="respondent-name">
              What should we call you?
            </label>
            <input
              ref={inputRef}
              id="respondent-name"
              type="text"
              maxLength={100}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder="Enter your name"
              value={name}
              onChange={(e) => handleChange(e.target.value)}
              onBlur={() => setGreeted(isValidName(name))}
              aria-required="true"
              aria-invalid={error}
              aria-describedby={error ? 'respondent-name-error' : undefined}
              data-testid="respondent-name"
            />
            {error && (
              <p className="error" id="respondent-name-error" role="alert">
                Please enter your name to start.
              </p>
            )}
            <p className="greeting" aria-live="polite" data-testid="greeting">
              {greeted && isValidName(name) ? greeting(name) : ''}
            </p>
          </div>

          <div className="actions-stack">
            <button type="submit" className="btn btn-primary" data-testid="start">
              {hasProgress ? 'Continue survey' : INTRO.button}
            </button>
            {hasProgress && (
              <button type="button" className="link-button" onClick={onStartOver} data-testid="start-over">
                Start over
              </button>
            )}
          </div>
        </form>
      </main>
      {config.isTest && <StoredResponses />}
    </>
  );
}
