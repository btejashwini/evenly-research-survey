/** Shown instead of the survey when the build is misconfigured. Fails closed: nothing can be submitted. */
export default function ConfigError() {
  return (
    <main className="card" data-testid="config-error">
      <h1 className="question">This survey isn’t available right now</h1>
      <p>Please check back a little later, or contact the person who sent you the link.</p>
    </main>
  );
}
