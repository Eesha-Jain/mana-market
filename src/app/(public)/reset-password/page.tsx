'use client';

import { useState, useEffect, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { updatePassword } from '@/lib/auth/client';
import { useToast } from '@/contexts/ToastContext';
import { useAuth } from '@/contexts/AuthContext';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { BrandWordmark } from '@/components/ui/BrandWordmark';

const SUPABASE_SETUP_MSG =
  'Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local, then restart the dev server.';

export default function Page() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const toast = useToast();
  const router = useRouter();
  const { user, isLoading, refreshSession } = useAuth();

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      toast.error(SUPABASE_SETUP_MSG, 12_000);
    }
  }, [toast]);

  useEffect(() => {
    if (isLoading) return;
    // Recovery links establish a session via the URL hash; refresh once on mount.
    void refreshSession().catch(() => {});
  }, [isLoading, refreshSession]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!isSupabaseConfigured()) {
      toast.error(SUPABASE_SETUP_MSG);
      return;
    }

    if (password.length < 6) {
      toast.error('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirm) {
      toast.error('Passwords do not match.');
      return;
    }

    setFormError(null);
    setLoading(true);
    try {
      if (!user) {
        await refreshSession();
      }

      const result = await updatePassword(password);
      if (!result.success) {
        const message =
          result.error ??
          'Could not update password. Open the reset link from your email again.';
        setFormError(message);
        toast.error(message);
        return;
      }

      toast.success('Password updated');
      router.push('/manage');
    } catch (err) {
      console.error('[reset-password]', err);
      toast.error(err instanceof Error ? err.message : 'Could not update password.');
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
          <p className="auth-subtitle">Choose a new password</p>
        </div>

        <form onSubmit={handleSubmit} className="auth-form" noValidate>
          {formError && (
            <div className="auth-form-error" role="alert">
              {formError}
            </div>
          )}

          <div className="form-group">
            <label htmlFor="password">New password</label>
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              placeholder="••••••••"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
              autoFocus
              minLength={6}
            />
          </div>

          <div className="form-group">
            <label htmlFor="confirm">Confirm password</label>
            <input
              id="confirm"
              type="password"
              autoComplete="new-password"
              placeholder="••••••••"
              value={confirm}
              onChange={e => setConfirm(e.target.value)}
              required
              minLength={6}
            />
          </div>

          <button type="submit" className="btn-primary btn-full" disabled={loading}>
            {loading ? 'Updating…' : 'Update password'}
          </button>
        </form>

        <p className="auth-footer">
          <Link href="/login">Back to sign in</Link>
        </p>
      </div>
    </div>
  );
}
