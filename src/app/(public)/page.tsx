'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { PackagingHero } from '@/components/ui/PackagingHero';

export default function Page() {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && user) router.replace('/manage');
  }, [user, isLoading, router]);

  if (isLoading) return <div className="loading-full"><div className="spinner" /></div>;
  if (user) return null;
  return <PackagingHero />;
}
