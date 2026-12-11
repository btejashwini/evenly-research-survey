import { useEffect, useRef, useState } from 'react';
import { THANKS } from '../survey/spec';
import type { ResponsePayload } from '../survey/payload';
import StoredResponses from './StoredResponses';
import { config } from '../config';

interface Props {
  submitted: ResponsePayload | null;
  onNewResponse: () => void;
}

export default function Thanks({ submitted, onNewResponse }: Props) {
  const ref = useRef<HTMLHeadingElement>(null);
  const [showPayload, setShowPayload] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
    ref.current?.focus({ preventScroll: true });
  }, []);

  return (
    <>
      <main className="card thanks" data-testid="screen-thanks">
        <h1 ref={ref} tabIndex={-1}>
          {THANKS.title}
        </h1>
        {THANKS.paragraphs.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </main>

      {config.isTest && submitted && (
      <>
      <section className="test-tools" aria-label="Submitted response (test mode)">
        <h2>Test mode</h2>
        <p>
          {config.transport === 'sheets'
            ? 'Your test response was recorded in the TEST tabs'
            : 'Your test response was saved in this browser only'}{' '}
          (ID: <code>{submitted.response_id}</code>).
        </p>
        <div className="row">
          <button type="button" className="btn btn-small" onClick={() => setShowPayload((s) => !s)}>
            {showPayload ? 'Hide' : 'Show'} submitted payload
          </button>
          <button type="button" className="btn btn-small" onClick={onNewResponse} data-testid="new-response">
            Start a new test response
          </button>
        </div>
        {showPayload && <pre data-testid="submitted-payload">{JSON.stringify(submitted, null, 2)}</pre>}
      </section>
      <StoredResponses />
      </>
      )}
    </>
  );
}
