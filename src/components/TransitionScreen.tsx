import { useEffect, useRef } from 'react';
import { SECTIONS, type Transition } from '../survey/spec';

interface Props {
  transition: Transition;
  onBack: () => void;
  onContinue: () => void;
}

/** Friendly pause between sections. Not a question; the respondent decides when to move on. */
export default function TransitionScreen({ transition: t, onBack, onContinue }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [t.afterScreenId]);

  return (
    <main className="card transition" data-testid={`screen-transition-${t.completedSection}`}>
      <div
        className="section-steps"
        role="img"
        aria-label={`${t.completedSection} of ${SECTIONS.length} sections completed`}
      >
        {SECTIONS.map((s) => (
          <span key={s.number} className={`step${s.number <= t.completedSection ? ' done' : ''}`} />
        ))}
      </div>

      <div className="t-body">
        <span className="check" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
        <h1 ref={headingRef} tabIndex={-1} className="t-heading">
          {t.heading}
        </h1>
        <p className="t-message">{t.message}</p>

        {t.next && (
          <section className="up-next" aria-label="Next section">
            <p className="eyebrow">{t.next.label}</p>
            <h2>{t.next.title}</h2>
            <p>{t.next.description}</p>
          </section>
        )}

        {t.closing && <p className="t-closing">{t.closing}</p>}
      </div>

      <div className="nav">
        <button type="button" className="btn btn-secondary" onClick={onBack} data-testid="back">
          Back
        </button>
        <button type="button" className="btn btn-primary" onClick={onContinue} data-testid="continue">
          {t.button}
        </button>
      </div>
    </main>
  );
}
