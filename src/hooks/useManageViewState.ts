'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { InventorySortDir, InventorySortField } from '@/components/inventory/InventoryTable';

export type ManageTab = 'draft' | 'reviewed' | 'ready' | 'live';
export type LiveFilter = 'all' | 'listed' | 'sold' | 'csv';

function parseTab(value: string | null): ManageTab {
  return value === 'reviewed' || value === 'ready' || value === 'live' ? value : 'draft';
}

function parseLiveFilter(value: string | null): LiveFilter {
  return value === 'listed' || value === 'sold' || value === 'csv' ? value : 'all';
}

function parseSortField(value: string | null): InventorySortField {
  return value === 'updated' || value === 'price' || value === 'quantity' ? value : 'title';
}

function parseSortDir(value: string | null): InventorySortDir {
  return value === 'asc' ? 'asc' : 'desc';
}

export function useManageViewState() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const searchKey = searchParams.toString();
  const [activeTab, setActiveTab] = useState<ManageTab>(() => parseTab(searchParams.get('tab')));
  const [liveFilter, setLiveFilter] = useState<LiveFilter>(() => parseLiveFilter(searchParams.get('live')));
  const [sortField, setSortField] = useState<InventorySortField>(() => parseSortField(searchParams.get('sort')));
  const [sortDir, setSortDir] = useState<InventorySortDir>(() =>
    searchParams.has('dir') ? parseSortDir(searchParams.get('dir')) : searchParams.get('sort') === 'title' || !searchParams.has('sort') ? 'asc' : 'desc',
  );
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('q') ?? '');
  const [needsAttentionOnly, setNeedsAttentionOnly] = useState(() => searchParams.get('attention') === '1');

  useEffect(() => {
    const params = new URLSearchParams();
    if (activeTab !== 'draft') params.set('tab', activeTab);
    if (activeTab === 'live' && liveFilter !== 'all') params.set('live', liveFilter);
    if (sortField !== 'updated') params.set('sort', sortField);
    if (sortDir !== 'desc') params.set('dir', sortDir);
    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    if (needsAttentionOnly) params.set('attention', '1');
    const query = params.toString();
    if (query !== searchKey) router.replace(query ? `/manage?${query}` : '/manage', { scroll: false });
  }, [activeTab, liveFilter, sortField, sortDir, searchQuery, needsAttentionOnly, router, searchKey]);

  return {
    activeTab,
    setActiveTab,
    liveFilter,
    setLiveFilter,
    sortField,
    setSortField,
    sortDir,
    setSortDir,
    searchQuery,
    setSearchQuery,
    needsAttentionOnly,
    setNeedsAttentionOnly,
  };
}
