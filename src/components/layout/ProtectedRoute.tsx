'use client';

import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { consumeIntentionalSignOut } from '@/lib/auth/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';

function loginRedirectPath(pathname: string | null): string {
  if (!pathname || pathname === '/login') return '/login';
  return `/login?next=${encodeURIComponent(pathname)}`;
}

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, isLoading, refreshSession } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const [sessionChecked, setSessionChecked] = useState(false);
  const hadUserRef = useRef(false);

  useEffect(() => {
    if (isLoading) return;

    if (user) {
      hadUserRef.current = true;
      setSessionChecked(true);
      return;
    }

    const redirectToLogin = (showExpiryToast: boolean) => {
      if (showExpiryToast && !consumeIntentionalSignOut()) {
        toast.error('Session expired — please sign in again.');
      }
      hadUserRef.current = false;
      router.replace(loginRedirectPath(pathname));
    };

    if (sessionChecked) {
      redirectToLogin(hadUserRef.current);
      return;
    }

    let active = true;
    void refreshSession()
      .then(resolved => {
        if (!active) return;
        setSessionChecked(true);
        if (!resolved) redirectToLogin(false);
      })
      .catch(() => {
        if (!active) return;
        setSessionChecked(true);
        redirectToLogin(false);
      });

    return () => {
      active = false;
    };
  }, [user, isLoading, sessionChecked, router, refreshSession, pathname, toast]);

  if (isLoading || (!user && !sessionChecked)) {
    return (
      <div className="loading-full">
        <div className="spinner" />
      </div>
    );
  }

  if (!user) return null;

  return <>{children}</>;
}
