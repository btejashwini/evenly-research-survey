import { useEffect, useRef } from 'react';
import type { Answers, AnswerValue, Screen } from '../survey/spec';
import { SECTIONS, sectionPosition } from '../survey/spec';
import { visibleFields } from '../survey/logic';
import FieldInput from './FieldInput';

interface Props {
  screen: Screen;
  position: number; // 0-based index of this screen
  total: number;
  answers: Answers;
  /** Messages for fields that block Continue, keyed by field id. */
  problems: Record<string, string>;
  onChange: (id: string, value: AnswerValue | undefined) => void;
  onBack: () => void;
  onContinue: () => void;
  continueLabel: string;
}

export default function QuestionScreen({
  screen,
  position,
  total,
  answers,
  problems,
  onChange,
  onBack,
  onContinue,
  continueLabel,
}: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const fields = visibleFields(screen, answers);
  const [main, ...followUps] = fields;
  const headingId = `${screen.id}-heading`;

  useEffect(() => {
    window.scrollTo(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [screen.id]);

  const problemIds = Object.keys(problems);
  const firstMissing = problemIds[0];
  useEffect(() => {
    if (firstMissing) {
      document.getElementById(`${firstMissing}-error`)?.scrollIntoView({ block: 'center' });
    }
  }, [firstMissing, problemIds.length]);

  const percent = Math.round(((position + 1) / total) * 100);
  // Question numbers restart at 1 in each section.
  const pos = sectionPosition(screen);
  const progressText = pos ? `Question ${pos.index} of ${pos.count}` : 'Optional last step';
  const sectionText = screen.sectionNumber
    ? `Section ${screen.sectionNumber} of ${SECTIONS.length} · ${screen.sectionTitle}`
    : screen.sectionTitle;

  const errorFor = (id: string) => problems[id];

  return (
    <main className="card" data-testid={`screen-${screen.id}`}>
      <div className="progress">
        <div className="progress-meta">
          <span>{progressText}</span>
          <span>{sectionText}</span>
        </div>
        <div
          className="progress-track"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-label="Survey progress"
        >
          <div className="progress-fill" style={{ width: `${percent}%` }} />
        </div>
      </div>

      <h1 id={headingId} ref={headingRef} tabIndex={-1} className="question">
        {main.label}
        {!main.required && <span className="tag">Optional</span>}
      </h1>
      {screen.note && <p className="note">{screen.note}</p>}

      <FieldInput
        key={main.id}
        field={main}
        value={answers[main.id]}
        headingId={headingId}
        answers={answers}
        error={errorFor(main.id)}
        onChange={(v) => onChange(main.id, v)}
      />

      {followUps.map((f) => (
        <FieldInput
          key={f.id}
          field={f}
          value={answers[f.id]}
          answers={answers}
          error={errorFor(f.id)}
          onChange={(v) => onChange(f.id, v)}
        />
      ))}

      <div className="nav">
        <button type="button" className="btn btn-secondary" onClick={onBack} data-testid="back">
          Back
        </button>
        <button type="button" className="btn btn-primary" onClick={onContinue} data-testid="continue">
          {continueLabel}
        </button>
      </div>
    </main>
  );
}
