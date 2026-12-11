import { useEffect } from 'react';
import type { Answers, Screen } from '../survey/spec';
import { SCREENS, sectionPosition } from '../survey/spec';
import { visibleFields } from '../survey/logic';
import type { ResponsePayload } from '../survey/payload';

interface Props {
  answers: Answers;
  preview: ResponsePayload;
  respondentName: string;
  onEditName: () => void;
  onEdit: (screenIndex: number) => void;
  onBack: () => void;
  onSubmit: () => void;
  saveFailed: boolean;
}

const reviewLabel = (screen: Screen): string => {
  const pos = sectionPosition(screen);
  return pos ? `Section ${screen.sectionNumber} · Question ${pos.index}` : 'Optional follow-up';
};

const display = (v: string | string[] | undefined): string => {
  if (v === undefined) return '';
  return Array.isArray(v) ? v.join(', ') : v.trim();
};

export default function Review({ answers, preview, respondentName, onEditName, onEdit, onBack, onSubmit, saveFailed }: Props) {
  useEffect(() => {
    window.scrollTo(0, 0);
    document.getElementById('review-heading')?.focus({ preventScroll: true });
  }, []);

  return (
    <main className="card" data-testid="screen-review">
      <div className="progress">
        <div className="progress-meta">
          <span>Final step</span>
          <span>Review</span>
        </div>
        <div className="progress-track" role="progressbar" aria-valuenow={100} aria-valuemin={0} aria-valuemax={100} aria-label="Survey progress">
          <div className="progress-fill" style={{ width: '100%' }} />
        </div>
      </div>

      <h1 className="question" tabIndex={-1} id="review-heading">
        Review your answers
      </h1>
      <p className="note">
        Take a look before you submit. You can change any answer. Skipped optional questions are fine.
      </p>

      <div className="review-list">
        <section className="review-item">
          <div className="review-head">
            <h2>Your name</h2>
            <button type="button" className="link-button" onClick={onEditName} data-testid="edit-name">
              Edit
            </button>
          </div>
          <p className="review-a" data-testid="review-name">{respondentName.trim()}</p>
        </section>
        {SCREENS.map((screen, idx) => (
          <section key={screen.id} className="review-item">
            <div className="review-head">
              <h2>{reviewLabel(screen)}</h2>
              <button type="button" className="link-button" onClick={() => onEdit(idx)} data-testid={`edit-${screen.id}`}>
                Edit
              </button>
            </div>
            {visibleFields(screen, answers).map((f) => {
              const text = display(answers[f.id]);
              return (
                <div key={f.id} className="review-qa">
                  <p className="review-q">{f.label}</p>
                  <p className={text ? 'review-a' : 'review-a skipped'}>{text || 'Skipped'}</p>
                </div>
              );
            })}
          </section>
        ))}
      </div>

      <p className="note">
        If you chose to share contact details, they are saved with your response. They will only be used
        for research follow-up.
      </p>

      <details className="payload">
        <summary data-testid="payload-toggle">Response payload preview (test mode)</summary>
        <p className="note">
          This is exactly what will be saved in this browser. <code>submitted_at</code> is filled in when you
          submit. Nothing is sent anywhere.
        </p>
        <pre data-testid="payload-preview">{JSON.stringify(preview, null, 2)}</pre>
      </details>

      {saveFailed && (
        <p className="error" role="alert">
          Your browser blocked local storage, so this test response could not be saved. Check your browser
          settings and try again.
        </p>
      )}

      <div className="nav">
        <button type="button" className="btn btn-secondary" onClick={onBack} data-testid="back">
          Back
        </button>
        <button type="button" className="btn btn-primary" onClick={onSubmit} data-testid="submit">
          Submit (test mode)
        </button>
      </div>
    </main>
  );
}
