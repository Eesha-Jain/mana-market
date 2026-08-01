import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="auth-page">
      <div className="auth-card organic-panel">
        <div className="auth-header">
          <h1 className="page-title">Page not found</h1>
          <p className="auth-subtitle">
            The page you&apos;re looking for doesn&apos;t exist or was moved.
          </p>
        </div>
        <Link href="/" className="btn-primary btn-full">
          Back to home
        </Link>
      </div>
    </div>
  );
}
