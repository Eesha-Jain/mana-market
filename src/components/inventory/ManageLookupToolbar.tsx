'use client';

import { RefreshCw } from 'lucide-react';

export function ManageLookupToolbar({
  selectedCount,
  totalCount,
  scopeLabel,
  noResultCount,
  disabled,
  onLookupSelected,
  onLookupAll,
  onRetryNoResult,
}: {
  selectedCount: number;
  totalCount: number;
  scopeLabel: string;
  noResultCount: number;
  disabled: boolean;
  onLookupSelected: () => void;
  onLookupAll: () => void;
  onRetryNoResult: () => void;
}) {
  return (
    <div className="manage-lookup-toolbar organic-panel">
      <span className="text-muted-sm">
        Queue a fresh lookup for selected items, previous misses, or all items in {scopeLabel}.
      </span>
      <div className="manage-lookup-toolbar-actions">
        <button type="button" className="btn-ghost" onClick={onLookupSelected} disabled={!selectedCount || disabled}>
          <RefreshCw size={16} strokeWidth={2} aria-hidden="true" />
          Look up selected ({selectedCount})
        </button>
        <button type="button" className="btn-secondary" onClick={onLookupAll} disabled={!totalCount || disabled}>
          <RefreshCw size={16} strokeWidth={2} aria-hidden="true" />
          Look up all in {scopeLabel} ({totalCount})
        </button>
        <button
          type="button"
          className="btn-ghost"
          onClick={onRetryNoResult}
          disabled={!noResultCount || disabled}
          title="Retry items whose last lookup found no match or had a provider error"
        >
          <RefreshCw size={16} strokeWidth={2} aria-hidden="true" />
          Retry no-result items ({noResultCount})
        </button>
      </div>
    </div>
  );
}
