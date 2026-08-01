'use client';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="auth-page">
      <div className="auth-card organic-panel">
        <div className="auth-header">
          <h1 className="page-title">Something went wrong</h1>
          <p className="auth-subtitle">
            {error.message || 'An unexpected error occurred.'}
          </p>
        </div>
        <button type="button" className="btn-primary btn-full" onClick={reset}>
          Try again
        </button>
      </div>
    </div>
  );
}
