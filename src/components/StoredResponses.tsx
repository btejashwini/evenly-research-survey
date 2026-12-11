import { useState } from 'react';
import { config } from '../config';
import { clearResponses, loadResponses } from '../survey/storage';

/** Test-mode tools: inspect, download or clear responses stored in this browser. */
export default function StoredResponses() {
  const [responses, setResponses] = useState(loadResponses);

  const download = () => {
    const blob = new Blob([JSON.stringify(responses, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'evenly-test-responses.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const clear = () => {
    if (window.confirm('Delete all test responses stored in this browser?')) {
      clearResponses();
      setResponses([]);
    }
  };

  return (
    <section className="test-tools" aria-label="Test mode tools">
      <h2>Test mode tools</h2>
      <p>
        {config.transport === 'sheets'
          ? 'This list is a local copy kept in this browser for testing; the real record is in the TEST tabs.'
          : 'Responses are stored only in this browser (localStorage) and are not sent anywhere.'}{' '}
        <strong data-testid="stored-count">{responses.length}</strong> stored.
      </p>
      <div className="row">
        <button type="button" className="btn btn-small" onClick={() => setResponses(loadResponses())}>
          Refresh
        </button>
        <button type="button" className="btn btn-small" onClick={download} disabled={!responses.length}>
          Download JSON
        </button>
        <button type="button" className="btn btn-small btn-danger" onClick={clear} disabled={!responses.length}>
          Clear all
        </button>
      </div>
      {responses.length > 0 && (
        <details>
          <summary>View stored responses (JSON)</summary>
          <pre data-testid="stored-json">{JSON.stringify(responses, null, 2)}</pre>
        </details>
      )}
    </section>
  );
}
