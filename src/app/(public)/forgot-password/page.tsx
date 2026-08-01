'use client';

import { useState, useEffect, type FormEvent } from 'react';
import Link from 'next/link';
import { resetPasswordForEmail } from '@/lib/auth/client';
import { useToast } from '@/contexts/ToastContext';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { BrandWordmark } from '@/components/ui/BrandWordmark';

const SUPABASE_SETUP_MSG =
  'Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local, then restart the dev server.';

export default function Page() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const toast = useToast();

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      toast.error(SUPABASE_SETUP_MSG, 12_000);
    }
  }, [toast]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!isSupabaseConfigured()) {
      toast.error(SUPABASE_SETUP_MSG);
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      toast.error('Enter your email address.');
      return;
    }

    setFormError(null);
    setLoading(true);
    try {
      const result = await resetPasswordForEmail(trimmedEmail);
      if (!result.success) {
        const message = result.error ?? 'Could not send reset email.';
        setFormError(message);
        toast.error(message);
        return;
      }
      setSent(true);
      toast.success('Check your email for a reset link.');
    } catch (err) {
      console.error('[forgot-password]', err);
      toast.error(err instanceof Error ? err.message : 'Could not send reset email.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-header">
          <BrandLogo variant="auth" decorative />
          <BrandWordmark as="h1" className="auth-wordmark" />
          <p className="auth-subtitle">
            {sent ? 'Reset link sent' : 'Reset your password'}
          </p>
        </div>

        {sent ? (
          <>
            <p className="auth-subtitle" style={{ marginBottom: 20, textAlign: 'left' }}>
              If an account exists for <strong>{email.trim()}</strong>, you&apos;ll receive
              an email with a link to choose a new password.
            </p>
            <p className="auth-footer">
              <Link href="/login">Back to sign in</Link>
            </p>
          </>
        ) : (
          <>
            <form onSubmit={handleSubmit} className="auth-form" noValidate>
              {formError && (
                <div className="auth-form-error" role="alert">
                  {formError}
                </div>
              )}

              <div className="form-group">
                <label htmlFor="email">Email</label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                  autoFocus
                />
              </div>

              <button type="submit" className="btn-primary btn-full" disabled={loading}>
                {loading ? 'Sending…' : 'Send reset link'}
              </button>
            </form>

            <p className="auth-footer">
              Remembered your password?{' '}
              <Link href="/login">Sign in</Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
