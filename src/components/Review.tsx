import { useEffect } from 'react';
import type { Answers, Screen } from '../survey/spec';
import { SCREENS, sectionPosition } from '../survey/spec';
import { resolveField, visibleFields } from '../survey/logic';
import type { ResponsePayload } from '../survey/payload';
import type { SubmitState } from '../survey/useSubmission';
import { config } from '../config';

interface Props {
  answers: Answers;
  preview: ResponsePayload;
  respondentName: string;
  onEditName: () => void;
  onEdit: (screenIndex: number) => void;
  onBack: () => void;
  onSubmit: () => void;
  status: SubmitState;
  locked: boolean;
  onRetry: () => void;
}

const reviewLabel = (screen: Screen): string => {
  const pos = sectionPosition(screen);
  return pos ? `Section ${screen.sectionNumber} · Question ${pos.index}` : 'Optional follow-up';
};

const display = (v: string | string[] | undefined): string => {
  if (v === undefined) return '';
  return Array.isArray(v) ? v.join(', ') : v.trim();
};

export default function Review({ answers, preview, respondentName, onEditName, onEdit, onBack, onSubmit, status, locked, onRetry }: Props) {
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
            <button type="button" className="link-button" onClick={onEditName} disabled={locked} data-testid="edit-name">
              Edit
            </button>
          </div>
          <p className="review-a" data-testid="review-name">{respondentName.trim()}</p>
        </section>
        {SCREENS.map((screen, idx) => (
          <section key={screen.id} className="review-item">
            <div className="review-head">
              <h2>{reviewLabel(screen)}</h2>
              <button type="button" className="link-button" onClick={() => onEdit(idx)} disabled={locked} data-testid={`edit-${screen.id}`}>
                Edit
              </button>
            </div>
            {visibleFields(screen, answers).map((f) => {
              const text = display(answers[f.id]);
              return (
                <div key={f.id} className="review-qa">
                  <p className="review-q">{f.variants ? resolveField(f, answers).label : f.label}</p>
                  <p className={text ? 'review-a' : 'review-a skipped'}>{text || 'Skipped'}</p>
                </div>
              );
            })}
          </section>
        ))}
      </div>

      <p className="note">
        Your name and contact details are kept separately from your answers, linked only by a response ID.
      </p>

      {config.isTest && (
        <details className="payload">
          <summary data-testid="payload-toggle">Response payload preview (test mode)</summary>
          <p className="note">
            This is exactly what will be {config.transport === 'sheets' ? 'sent to the TEST tabs' : 'saved in this browser'}.{' '}
            <code>submitted_at</code> is filled in when you submit.
          </p>
          <pre data-testid="payload-preview">{JSON.stringify(preview, null, 2)}</pre>
        </details>
      )}

      <div className="status-area" aria-live="polite" data-testid="submit-status" data-status={status.status}>
        {status.status === 'sending' && <p className="status sending">Sending your answers…</p>}
        {status.status === 'waiting' && (
          <p className="status retrying">
            We couldn’t reach the server just yet. Your answers are saved on this device and we’re trying again
            automatically. Please keep this page open.
          </p>
        )}
        {status.status === 'failed' && (
          <p className="error" role="alert">
            We still couldn’t send your answers. They’re saved on this device, so nothing is lost. Check your
            connection and try again.
          </p>
        )}
        {status.status === 'rejected' && (
          <p className="error" role="alert">
            We couldn’t accept this response. Please check your answers and try again. If it keeps happening, let
            the researcher know.
          </p>
        )}
      </div>

      <div className="nav">
        <button type="button" className="btn btn-secondary" onClick={onBack} disabled={locked} data-testid="back">
          Back
        </button>
        {status.status === 'failed' ? (
          <button type="button" className="btn btn-primary" onClick={onRetry} data-testid="retry">
            Try again
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            onClick={onSubmit}
            disabled={status.status === 'sending' || status.status === 'waiting'}
            aria-busy={status.status === 'sending'}
            data-testid="submit"
          >
            {status.status === 'sending' || status.status === 'waiting'
              ? 'Sending…'
              : config.isLive
                ? 'Submit'
                : `Submit (test mode)`}
          </button>
        )}
      </div>
    </main>
  );
}
