'use client';

import { useEffect, useMemo, useState } from 'react';
import type { UserItemWithCatalog } from '@/types';

export function useManageSelection({
  pageItems,
  filteredItems,
  resetKey,
  page,
}: {
  pageItems: UserItemWithCatalog[];
  filteredItems: UserItemWithCatalog[];
  resetKey: string;
  page: number;
}) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectAllOffer, setSelectAllOffer] = useState(false);
  const selectedItems = useMemo(
    () => filteredItems.filter(item => selectedIds.has(item.id)),
    [filteredItems, selectedIds],
  );
  const pageAllSelected = pageItems.length > 0 && pageItems.every(item => selectedIds.has(item.id));
  const allMatchingSelected = filteredItems.length > 0 && filteredItems.every(item => selectedIds.has(item.id));

  useEffect(() => {
    setSelectedIds(new Set());
    setSelectAllOffer(false);
  }, [resetKey]);

  useEffect(() => setSelectAllOffer(false), [page]);

  const clearSelection = () => {
    setSelectedIds(new Set());
    setSelectAllOffer(false);
  };

  const toggleSelect = (id: string) => {
    setSelectAllOffer(false);
    setSelectedIds(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (pageAllSelected) {
      setSelectedIds(previous => {
        const next = new Set(previous);
        for (const item of pageItems) next.delete(item.id);
        return next;
      });
      setSelectAllOffer(false);
      return;
    }
    setSelectedIds(previous => new Set([...previous, ...pageItems.map(item => item.id)]));
    setSelectAllOffer(filteredItems.length > pageItems.length);
  };

  const selectAllMatching = () => {
    setSelectedIds(new Set(filteredItems.map(item => item.id)));
    setSelectAllOffer(false);
  };

  const selectionBanner = selectedIds.size > 0 ? (
    <div className="manage-select-banner" role="status">
      {allMatchingSelected ? (
        <>
          <span>All {filteredItems.length} matching item{filteredItems.length !== 1 ? 's' : ''} selected.</span>
          <button type="button" className="btn-link btn-sm" onClick={clearSelection}>Clear selection</button>
        </>
      ) : selectAllOffer && filteredItems.length > pageItems.length ? (
        <>
          <span>{pageItems.length} on this page selected.</span>
          <button type="button" className="btn-link btn-sm" onClick={selectAllMatching}>
            Select all {filteredItems.length} matching
          </button>
          <button type="button" className="btn-ghost btn-sm" onClick={clearSelection}>Clear</button>
        </>
      ) : (
        <>
          <span>
            {selectedIds.size} selected
            {pageAllSelected && filteredItems.length > pageItems.length ? ' (this page)' : ''}.
          </span>
          <button type="button" className="btn-link btn-sm" onClick={clearSelection}>Clear selection</button>
        </>
      )}
    </div>
  ) : null;

  return {
    selectedIds,
    selectedItems,
    pageAllSelected,
    allMatchingSelected,
    selectionBanner,
    clearSelection,
    toggleSelect,
    toggleSelectAll,
  };
}
