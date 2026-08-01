'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useInventory } from '@/contexts/InventoryContext';
import { useTags } from '@/contexts/TagsContext';
import { useToast } from '@/contexts/ToastContext';
import {
  MARKETPLACE_LABELS,
  MARKETPLACE_PLATFORMS,
  WORKFLOW_STATUS,
  type MarketplacePlatform,
  type UserItemWithCatalog,
  type WorkflowStatus,
} from '@/types';
import { TabBar } from '@/components/ui/TabBar';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { InventoryItemsView } from '@/components/inventory/InventoryItemsView';
import { InventoryViewToggle } from '@/components/inventory/InventoryViewToggle';
import type { InventorySortDir, InventorySortField } from '@/components/inventory/InventoryTable';
import { TagFilter, type TagFilterValue } from '@/components/inventory/TagFilter';
import { BulkTagSelect } from '@/components/inventory/BulkTagSelect';
import { UserItemModal } from '@/components/inventory/UserItemModal';
import { CsvExportModal } from '@/components/upload/CsvExportModal';
import { useInventoryViewMode } from '@/hooks/useInventoryViewMode';
import {
  filterByWorkflow,
  filterLiveItems,
  getItemTitle,
  getItemUpc,
  hasConfirmedListingPrice,
  isItemNeedsAction,
} from '@/utils/items';
import { isItemListingLocked } from '@/utils/listingLock';
import { getAccessToken } from '@/lib/supabase/client';
import {
  delistSoldFromOtherPlatformsAction,
  listOnMarketplaceAction,
  syncAllLiveItemsAction,
} from '@/lib/marketplaces/actions';
import { deleteSoldUserItemsAction } from '@/lib/inventory/actions';
import './page.css';

type ManageTab = 'draft' | 'reviewed' | 'ready' | 'live';
type LiveFilter = 'all' | 'listed' | 'sold' | 'csv';

type ConfirmState =
  | { kind: 'delete-selected' }
  | { kind: 'remove-sold' }
  | { kind: 'remove-row'; id: string }
  | { kind: 'delete-modal' }
  | { kind: 'list-platforms' }
  | { kind: 'delist-sold' };

const PAGE_SIZE = 50;

const MANAGE_TAB_DEFS = [
  { id: 'draft' as const, label: 'Draft' },
  { id: 'reviewed' as const, label: 'Reviewed' },
  { id: 'ready' as const, label: 'Ready to export' },
  { id: 'live' as const, label: 'Live' },
];

function tabToWorkflow(tab: ManageTab): WorkflowStatus | 'live' {
  if (tab === 'draft') return WORKFLOW_STATUS.Draft;
  if (tab === 'reviewed') return WORKFLOW_STATUS.Reviewed;
  if (tab === 'ready') return WORKFLOW_STATUS.Ready;
  return 'live';
}

function isCsvExportedOnly(item: UserItemWithCatalog): boolean {
  return (
    item.workflowStatus === WORKFLOW_STATUS.Listed &&
    Object.keys(item.marketplaceListings).length === 0
  );
}

function parseTab(value: string | null): ManageTab {
  if (value === 'reviewed' || value === 'ready' || value === 'live' || value === 'draft') {
    return value;
  }
  return 'draft';
}

function parseLiveFilter(value: string | null): LiveFilter {
  if (value === 'listed' || value === 'sold' || value === 'csv' || value === 'all') {
    return value;
  }
  return 'all';
}

function parseSortField(value: string | null): InventorySortField {
  if (value === 'title' || value === 'price' || value === 'quantity' || value === 'updated') {
    return value;
  }
  return 'updated';
}

function parseSortDir(value: string | null): InventorySortDir {
  if (value === 'asc' || value === 'desc') return value;
  return 'desc';
}

function itemMatchesSearch(item: UserItemWithCatalog, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const title = getItemTitle(item).toLowerCase();
  const upc = (getItemUpc(item) ?? '').toLowerCase();
  const sku = (item.originalSku ?? '').toLowerCase();
  const referenceId = item.referenceId.toLowerCase();
  return (
    title.includes(q) ||
    upc.includes(q) ||
    sku.includes(q) ||
    referenceId.includes(q)
  );
}

function compareItems(
  a: UserItemWithCatalog,
  b: UserItemWithCatalog,
  field: InventorySortField,
  dir: InventorySortDir,
): number {
  let cmp = 0;
  if (field === 'title') {
    cmp = getItemTitle(a).localeCompare(getItemTitle(b), undefined, { sensitivity: 'base' });
  } else if (field === 'price') {
    cmp = a.price - b.price;
  } else if (field === 'quantity') {
    cmp = a.quantity - b.quantity;
  } else {
    cmp = a.updatedAt.localeCompare(b.updatedAt);
  }
  return dir === 'asc' ? cmp : -cmp;
}

export default function ManagePage() {
  return (
    <Suspense
      fallback={
        <div className="page manage-page">
          <div className="page-header manage-header">
            <div>
              <h1 className="page-title">Manage Items</h1>
              <p className="page-subtitle">Loading…</p>
            </div>
          </div>
        </div>
      }
    >
      <ManagePageInner />
    </Suspense>
  );
}

function ManagePageInner() {
  const { items, updateItem, removeItem, refreshItems, requestLookupRetry, isLoading } =
    useInventory();
  const { getTagIdsForItem } = useTags();
  const toast = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { viewMode, setViewMode } = useInventoryViewMode();

  const [activeTab, setActiveTab] = useState<ManageTab>(() => parseTab(searchParams.get('tab')));
  const [liveFilter, setLiveFilter] = useState<LiveFilter>(() =>
    parseLiveFilter(searchParams.get('live')),
  );
  const [sortField, setSortField] = useState<InventorySortField>(() =>
    parseSortField(searchParams.get('sort')),
  );
  const [sortDir, setSortDir] = useState<InventorySortDir>(() =>
    parseSortDir(searchParams.get('dir')),
  );
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('q') ?? '');
  const [tagFilter, setTagFilter] = useState<TagFilterValue>('all');
  const [needsAttentionOnly, setNeedsAttentionOnly] = useState(
    () => searchParams.get('attention') === '1',
  );
  const [page, setPage] = useState(1);
  const [selectedItem, setSelectedItem] = useState<UserItemWithCatalog | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedPlatforms, setSelectedPlatforms] = useState<MarketplacePlatform[]>([
    'ebay',
  ]);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  useEffect(() => {
    const params = new URLSearchParams();
    if (activeTab !== 'draft') params.set('tab', activeTab);
    if (activeTab === 'live' && liveFilter !== 'all') params.set('live', liveFilter);
    if (sortField !== 'updated') params.set('sort', sortField);
    if (sortDir !== 'desc') params.set('dir', sortDir);
    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    if (needsAttentionOnly) params.set('attention', '1');
    const qs = params.toString();
    router.replace(qs ? `/manage?${qs}` : '/manage', { scroll: false });
  }, [activeTab, liveFilter, sortField, sortDir, searchQuery, needsAttentionOnly, router]);

  const tabItems = useMemo(() => {
    const workflow = tabToWorkflow(activeTab);
    if (workflow === 'live') {
      const live = filterLiveItems(items);
      if (liveFilter === 'listed') {
        return live.filter(i => i.workflowStatus === WORKFLOW_STATUS.Listed && !isCsvExportedOnly(i));
      }
      if (liveFilter === 'sold') {
        return live.filter(i => i.workflowStatus === WORKFLOW_STATUS.Sold);
      }
      if (liveFilter === 'csv') {
        return live.filter(isCsvExportedOnly);
      }
      return live;
    }
    return filterByWorkflow(items, workflow);
  }, [items, activeTab, liveFilter]);

  const filteredItems = useMemo(() => {
    const matched = tabItems.filter(item => {
      if (!itemMatchesSearch(item, searchQuery)) return false;
      if (tagFilter !== 'all') {
        const tagIds = getTagIdsForItem(item.id);
        if (tagFilter === 'untagged') {
          if (tagIds.length > 0) return false;
        } else if (!tagIds.includes(tagFilter)) {
          return false;
        }
      }
      if (!needsAttentionOnly) return true;
      return (
        isItemNeedsAction(item) ||
        (item.workflowStatus === WORKFLOW_STATUS.Draft && !hasConfirmedListingPrice(item.price))
      );
    });
    return [...matched].sort((a, b) => compareItems(a, b, sortField, sortDir));
  }, [tabItems, searchQuery, sortField, sortDir, needsAttentionOnly, tagFilter, getTagIdsForItem]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredItems.slice(start, start + PAGE_SIZE);
  }, [filteredItems, safePage]);

  const needsAttentionCount = useMemo(
    () =>
      items.filter(
        i =>
          isItemNeedsAction(i) ||
          (i.workflowStatus === WORKFLOW_STATUS.Draft && !hasConfirmedListingPrice(i.price)),
      ).length,
    [items],
  );

  const pricedDrafts = useMemo(
    () =>
      filterByWorkflow(items, WORKFLOW_STATUS.Draft).filter(i =>
        hasConfirmedListingPrice(i.price),
      ),
    [items],
  );

  const reviewedAll = useMemo(
    () => filterByWorkflow(items, WORKFLOW_STATUS.Reviewed),
    [items],
  );

  const workflowCounts = useMemo(() => {
    const draft = filterByWorkflow(items, WORKFLOW_STATUS.Draft).length;
    const reviewed = filterByWorkflow(items, WORKFLOW_STATUS.Reviewed).length;
    const ready = filterByWorkflow(items, WORKFLOW_STATUS.Ready).length;
    const live = filterLiveItems(items).length;
    return { draft, reviewed, ready, live, total: draft + reviewed + ready + live };
  }, [items]);

  const manageTabs = useMemo(
    () =>
      MANAGE_TAB_DEFS.map(tab => ({
        ...tab,
        count:
          tab.id === 'draft'
            ? workflowCounts.draft
            : tab.id === 'reviewed'
              ? workflowCounts.reviewed
              : tab.id === 'ready'
                ? workflowCounts.ready
                : workflowCounts.live,
      })),
    [workflowCounts],
  );

  useEffect(() => {
    setPage(1);
  }, [activeTab, liveFilter, searchQuery, sortField, sortDir, needsAttentionOnly, tagFilter]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const readyItems = useMemo(
    () => filterByWorkflow(items, WORKFLOW_STATUS.Ready),
    [items],
  );

  const selectedTabItems = useMemo(
    () => filteredItems.filter(i => selectedIds.has(i.id)),
    [filteredItems, selectedIds],
  );

  const draftEligibleForReviewed = useMemo(
    () => selectedTabItems.filter(i => hasConfirmedListingPrice(i.price)),
    [selectedTabItems],
  );

  const selectedIndex = useMemo(() => {
    if (!selectedItem) return -1;
    return filteredItems.findIndex(i => i.id === selectedItem.id);
  }, [filteredItems, selectedItem]);

  const clearSelection = () => setSelectedIds(new Set());

  const setTab = (tab: ManageTab) => {
    setActiveTab(tab);
    clearSelection();
    setSelectedItem(null);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const pageAllSelected =
    pageItems.length > 0 && pageItems.every(i => selectedIds.has(i.id));

  /** Select / clear the current page only (matches the table checkbox). */
  const toggleSelectAll = () => {
    if (pageAllSelected) {
      setSelectedIds(prev => {
        const next = new Set(prev);
        for (const item of pageItems) next.delete(item.id);
        return next;
      });
      return;
    }
    setSelectedIds(prev => {
      const next = new Set(prev);
      for (const item of pageItems) next.add(item.id);
      return next;
    });
  };

  const selectAllMatching = () => {
    setSelectedIds(new Set(filteredItems.map(i => i.id)));
  };

  const handleSortChange = (field: InventorySortField) => {
    if (field === sortField) {
      setSortDir(prev => (prev === 'asc' ? 'desc' : 'asc'));
      return;
    }
    setSortField(field);
    setSortDir(field === 'title' ? 'asc' : 'desc');
  };

  const moveSelected = (status: WorkflowStatus, label: string) => {
    if (!selectedTabItems.length) return;
    for (const item of selectedTabItems) {
      updateItem(item.id, { workflowStatus: status });
    }
    toast.success(
      `Moved ${selectedTabItems.length} item${selectedTabItems.length !== 1 ? 's' : ''} to ${label}`,
    );
    clearSelection();
  };

  const handleMoveDraftToReviewed = () => {
    if (!draftEligibleForReviewed.length) {
      toast.info('Select items with a confirmed price to move to Reviewed.');
      return;
    }
    for (const item of draftEligibleForReviewed) {
      updateItem(item.id, { workflowStatus: WORKFLOW_STATUS.Reviewed });
    }
    toast.success(
      `Moved ${draftEligibleForReviewed.length} item${
        draftEligibleForReviewed.length !== 1 ? 's' : ''
      } to Reviewed`,
    );
    clearSelection();
  };

  /** Frictionless: priced drafts → Ready in one hop. */
  const handleQueuePricedDraftsForExport = () => {
    if (!pricedDrafts.length) {
      toast.info('Confirm a price on draft items first.');
      return;
    }
    for (const item of pricedDrafts) {
      updateItem(item.id, { workflowStatus: WORKFLOW_STATUS.Ready });
    }
    toast.success(
      `Queued ${pricedDrafts.length} priced draft${pricedDrafts.length !== 1 ? 's' : ''} for export.`,
    );
    setTab('ready');
  };

  const handleQueueAllReviewedForExport = () => {
    if (!reviewedAll.length) {
      toast.info('No reviewed items to queue.');
      return;
    }
    for (const item of reviewedAll) {
      updateItem(item.id, { workflowStatus: WORKFLOW_STATUS.Ready });
    }
    toast.success(
      `Queued ${reviewedAll.length} reviewed item${reviewedAll.length !== 1 ? 's' : ''} for export.`,
    );
    setTab('ready');
  };

  const handleLookupAgain = () => {
    if (!selectedTabItems.length) return;
    requestLookupRetry(selectedTabItems.map(i => i.id));
    toast.info(
      `Looking up ${selectedTabItems.length} item${selectedTabItems.length !== 1 ? 's' : ''} again…`,
    );
    clearSelection();
  };

  const handleOpenItem = (item: UserItemWithCatalog) => {
    setSelectedItem(item);
  };

  const modalReadOnly =
    !!selectedItem &&
    (selectedItem.workflowStatus === WORKFLOW_STATUS.Ready || isItemListingLocked(selectedItem));

  const handleSaveItem = (updates: Partial<UserItemWithCatalog>) => {
    if (!selectedItem || modalReadOnly) return;
    const nextPrice = updates.price ?? selectedItem.price;
    const nextStatus =
      selectedItem.workflowStatus === WORKFLOW_STATUS.Draft &&
      hasConfirmedListingPrice(nextPrice)
        ? WORKFLOW_STATUS.Reviewed
        : selectedItem.workflowStatus === WORKFLOW_STATUS.Reviewed &&
            !hasConfirmedListingPrice(nextPrice)
          ? WORKFLOW_STATUS.Draft
          : selectedItem.workflowStatus;

    updateItem(selectedItem.id, { ...updates, workflowStatus: nextStatus });
    setSelectedItem(prev => (prev ? { ...prev, ...updates, workflowStatus: nextStatus } : null));

    if (
      nextStatus === WORKFLOW_STATUS.Reviewed &&
      selectedItem.workflowStatus === WORKFLOW_STATUS.Draft
    ) {
      toast.success(
        'Saved as Reviewed. Use “Queue for export” on the Reviewed tab when the batch is ready.',
      );
    }
  };

  const handleUnlockReadyItem = () => {
    if (!selectedItem || selectedItem.workflowStatus !== WORKFLOW_STATUS.Ready) return;
    updateItem(selectedItem.id, { workflowStatus: WORKFLOW_STATUS.Reviewed });
    setSelectedItem(prev =>
      prev ? { ...prev, workflowStatus: WORKFLOW_STATUS.Reviewed } : null,
    );
    toast.info('Moved back to Reviewed — you can edit, then queue for export again.');
  };

  const goToAdjacentItem = (delta: -1 | 1) => {
    if (selectedIndex < 0) return;
    const next = filteredItems[selectedIndex + delta];
    if (!next) return;
    setSelectedItem(items.find(i => i.id === next.id) ?? next);
  };

  const listTargets = selectedTabItems.length ? selectedTabItems : readyItems;
  const guidedOnlyPlatforms = selectedPlatforms.every(p => p === 'facebook' || p === 'tcgplayer');
  const hasEbayPlatform = selectedPlatforms.includes('ebay');

  const handleListSelected = async () => {
    const targets = listTargets;
    if (!targets.length) return;
    setBusy(true);
    let listed = 0;
    let failed = 0;
    let lastError = '';
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Not signed in');
      for (const item of targets) {
        try {
          for (const platform of selectedPlatforms) {
            const updated = await listOnMarketplaceAction(token, item.id, platform);
            updateItem(item.id, updated);
            const listing = updated.marketplaceListings[platform];
            if (listing?.url && (platform === 'facebook' || platform === 'tcgplayer')) {
              window.open(listing.url, '_blank', 'noopener,noreferrer');
            }
          }
          listed += 1;
        } catch (err) {
          failed += 1;
          lastError = err instanceof Error ? err.message : 'Listing failed';
        }
      }
      if (listed > 0 && failed === 0) {
        if (guidedOnlyPlatforms) {
          toast.success(
            `Opened listing helper for ${listed} item(s). Complete the listing on the marketplace, then mark it live on the item.`,
          );
        } else if (hasEbayPlatform) {
          toast.success(`Listed ${listed} item(s) on selected platforms`);
        } else {
          toast.success(`Processed ${listed} item(s) on selected platforms`);
        }
      } else if (listed > 0) {
        toast.info(`Processed ${listed} item(s); ${failed} failed${lastError ? ` (${lastError})` : ''}`);
      } else {
        toast.error(lastError || 'Listing failed');
      }
      clearSelection();
      await refreshItems();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Listing failed');
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  const handleRefreshLive = async () => {
    setBusy(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Not signed in');
      const count = await syncAllLiveItemsAction(token);
      await refreshItems();
      toast.success(`Refreshed ${count} live item(s)`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Refresh failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDelistSoldElsewhere = async () => {
    setBusy(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Not signed in');
      const count = await delistSoldFromOtherPlatformsAction(token);
      await refreshItems();
      toast.success(`Processed ${count} sold item(s)`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delist failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveSold = async () => {
    setBusy(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Not signed in');
      const count = await deleteSoldUserItemsAction(token);
      await refreshItems();
      toast.success(`Removed ${count} sold item(s)`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Remove failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSelected = () => {
    if (!selectedTabItems.length) return;
    for (const item of selectedTabItems) {
      removeItem(item.id);
    }
    toast.success(`Removed ${selectedTabItems.length} item(s)`);
    clearSelection();
  };

  const handleCsvExported = (exported: UserItemWithCatalog[]) => {
    for (const item of exported) {
      updateItem(item.id, { workflowStatus: WORKFLOW_STATUS.Listed });
    }
    toast.success(
      `Exported ${exported.length} item${exported.length !== 1 ? 's' : ''} — moved to Live`,
    );
    clearSelection();
  };

  const togglePlatform = (platform: MarketplacePlatform) => {
    setSelectedPlatforms(prev =>
      prev.includes(platform) ? prev.filter(p => p !== platform) : [...prev, platform],
    );
  };

  const runConfirm = async () => {
    if (!confirm) return;
    if (confirm.kind === 'delete-selected') {
      handleDeleteSelected();
      setConfirm(null);
      return;
    }
    if (confirm.kind === 'remove-row') {
      removeItem(confirm.id);
      toast.success('Item removed');
      setConfirm(null);
      return;
    }
    if (confirm.kind === 'delete-modal') {
      if (selectedItem) {
        removeItem(selectedItem.id);
        setSelectedItem(null);
        toast.success('Item removed');
      }
      setConfirm(null);
      return;
    }
    if (confirm.kind === 'remove-sold') {
      await handleRemoveSold();
      setConfirm(null);
      return;
    }
    if (confirm.kind === 'list-platforms') {
      await handleListSelected();
      return;
    }
    if (confirm.kind === 'delist-sold') {
      await handleDelistSoldElsewhere();
      setConfirm(null);
    }
  };

  const exportTargets = selectedTabItems.length ? selectedTabItems : readyItems;
  const canSelect = true;
  const showList = !isLoading && filteredItems.length > 0;
  const showSearchEmpty =
    !isLoading &&
    tabItems.length > 0 &&
    filteredItems.length === 0 &&
    (searchQuery.trim().length > 0 || needsAttentionOnly);

  const confirmCopy = (() => {
    if (!confirm) return null;
    if (confirm.kind === 'delete-selected') {
      return {
        title: 'Delete selected items?',
        message: `Remove ${selectedTabItems.length} selected item${
          selectedTabItems.length !== 1 ? 's' : ''
        } from Mana Market? This cannot be undone.`,
        confirmLabel: 'Delete',
        danger: true,
      };
    }
    if (confirm.kind === 'remove-sold') {
      return {
        title: 'Remove sold items?',
        message: 'Remove all sold items from Mana Market? This cannot be undone.',
        confirmLabel: 'Remove sold',
        danger: true,
      };
    }
    if (confirm.kind === 'remove-row') {
      return {
        title: 'Remove item?',
        message: 'Remove this item from Mana Market? This cannot be undone.',
        confirmLabel: 'Remove',
        danger: true,
      };
    }
    if (confirm.kind === 'list-platforms') {
      const platformNames = selectedPlatforms.map(p => MARKETPLACE_LABELS[p]).join(', ');
      return {
        title: guidedOnlyPlatforms ? 'Open listing helpers?' : 'List on marketplaces?',
        message: guidedOnlyPlatforms
          ? `Open guided listing pages for ${listTargets.length} item(s) on ${platformNames}? You will finish each listing on the marketplace.`
          : `List ${listTargets.length} item(s) on ${platformNames}?`,
        confirmLabel: guidedOnlyPlatforms ? 'Open helpers' : 'List now',
        danger: false,
      };
    }
    if (confirm.kind === 'delist-sold') {
      return {
        title: 'Delist sold items elsewhere?',
        message:
          'For items marked sold on one marketplace, end active listings on the other connected platforms.',
        confirmLabel: 'Delist elsewhere',
        danger: false,
      };
    }
    return {
      title: 'Delete item?',
      message: 'Delete this item from Mana Market? This cannot be undone.',
      confirmLabel: 'Delete',
      danger: true,
    };
  })();

  return (
    <div className="page manage-page">
      <div className="page-header manage-header">
        <div>
          <h1 className="page-title">Manage Items</h1>
          <p className="page-subtitle">
            Confirm prices, queue for export, then list or download CSV. Use shortcuts below to skip busy stage hops.
          </p>
        </div>
        <Link href="/upload" className="btn-primary">
          Upload items
        </Link>
      </div>

      <div className="manage-stats organic-panel" aria-label="Inventory pipeline counts">
        {(
          [
            ['draft', 'Draft', workflowCounts.draft],
            ['reviewed', 'Reviewed', workflowCounts.reviewed],
            ['ready', 'Ready to export', workflowCounts.ready],
            ['live', 'Live', workflowCounts.live],
          ] as const
        ).map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            className={`manage-stat${activeTab === id ? ' manage-stat--active' : ''}`}
            onClick={() => setTab(id)}
          >
            <span className="manage-stat-count">{isLoading ? '—' : count}</span>
            <span className="manage-stat-label">{label}</span>
          </button>
        ))}
        <div className="manage-stat manage-stat--total">
          <span className="manage-stat-count">{isLoading ? '—' : workflowCounts.total}</span>
          <span className="manage-stat-label">Total</span>
        </div>
      </div>

      <div className="manage-toolbar organic-panel">
        <TabBar tabs={manageTabs} active={activeTab} onChange={setTab} />
        <div className="manage-toolbar-actions">
          <input
            type="search"
            className="manage-search"
            placeholder="Search title, UPC, SKU, reference ID…"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            aria-label="Search items"
          />
          <button
            type="button"
            className={`view-toggle-btn${needsAttentionOnly ? ' active' : ''}`}
            onClick={() => setNeedsAttentionOnly(v => !v)}
            title="Show ambiguous, not found, missing condition, or unpriced drafts"
          >
            Needs attention{needsAttentionCount > 0 ? ` (${needsAttentionCount})` : ''}
          </button>
          <InventoryViewToggle value={viewMode} onChange={setViewMode} />
        </div>
      </div>

      <div className="manage-tag-filter organic-panel">
        <TagFilter
          value={tagFilter}
          onChange={setTagFilter}
          selectedItemIds={[...selectedIds]}
        />
      </div>

      {isLoading && (
        <div className="manage-skeleton organic-panel" aria-busy="true" aria-label="Loading inventory">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="manage-skeleton-row" />
          ))}
        </div>
      )}

      {!isLoading && activeTab === 'draft' && tabItems.length === 0 && (
        <div className="empty-state organic-panel">
          <h2>Draft items appear here</h2>
          <p>Upload inventory, then confirm a price in review to mark items as Reviewed.</p>
          <Link href="/upload" className="btn-primary">Go to Upload</Link>
        </div>
      )}

      {!isLoading && activeTab === 'reviewed' && tabItems.length === 0 && (
        <div className="empty-state organic-panel">
          <h2>No reviewed items yet</h2>
          <p>Confirm a price on draft items to move them here, then queue them for export.</p>
          <button type="button" className="btn-secondary" onClick={() => setTab('draft')}>
            View Draft
          </button>
        </div>
      )}

      {!isLoading && activeTab === 'ready' && tabItems.length === 0 && (
        <div className="empty-state organic-panel">
          <h2>Nothing ready to export</h2>
          <p>Move reviewed items here when you are ready to export CSV or list on marketplaces.</p>
          <button type="button" className="btn-secondary" onClick={() => setTab('reviewed')}>
            View Reviewed
          </button>
        </div>
      )}

      {!isLoading && activeTab === 'live' && tabItems.length === 0 && (
        <div className="empty-state organic-panel">
          <h2>No live listings</h2>
          <p>
            {liveFilter === 'all'
              ? 'Exported or marketplace-listed items will show up here.'
              : 'No items match this live filter.'}
          </p>
          <button type="button" className="btn-secondary" onClick={() => setTab('ready')}>
            View Ready to export
          </button>
        </div>
      )}

      {showSearchEmpty && (
        <div className="empty-state organic-panel">
          <h2>No matching items</h2>
          <p>
            {needsAttentionOnly
              ? 'Nothing needs attention in this tab right now.'
              : 'Try a different title, UPC, SKU, or reference ID.'}
          </p>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              setSearchQuery('');
              setNeedsAttentionOnly(false);
            }}
          >
            Clear filters
          </button>
        </div>
      )}

      {activeTab === 'draft' && tabItems.length > 0 && (
        <div className="manage-ready-actions organic-panel">
          <p className="text-muted-sm">
            {tabItems.length} draft item{tabItems.length !== 1 ? 's' : ''}
            {pricedDrafts.length > 0
              ? ` · ${pricedDrafts.length} priced and ready to queue`
              : ''}.
            {selectedIds.size > 0 ? ` ${selectedIds.size} selected.` : ''}
          </p>
          <div className="manage-action-row">
            <button
              type="button"
              className="btn-ghost"
              onClick={toggleSelectAll}
              disabled={!pageItems.length}
            >
              {pageAllSelected ? 'Clear page' : 'Select page'}
            </button>
            {filteredItems.length > pageItems.length && (
              <button
                type="button"
                className="btn-ghost"
                onClick={selectAllMatching}
                disabled={!filteredItems.length}
              >
                Select all {filteredItems.length} matching
              </button>
            )}
            <BulkTagSelect selectedItemIds={[...selectedIds]} />
            <button
              type="button"
              className="btn-secondary"
              onClick={handleMoveDraftToReviewed}
              disabled={!draftEligibleForReviewed.length}
            >
              Move to Reviewed ({draftEligibleForReviewed.length || 0})
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={handleQueuePricedDraftsForExport}
              disabled={!pricedDrafts.length}
              title="Skip Reviewed — send all priced drafts straight to Ready to export"
            >
              Queue priced for export ({pricedDrafts.length})
            </button>
            <button
              type="button"
              className="btn-danger-ghost"
              onClick={() => setConfirm({ kind: 'delete-selected' })}
              disabled={!selectedTabItems.length}
            >
              Delete selected ({selectedTabItems.length || 0})
            </button>
          </div>
        </div>
      )}

      {activeTab === 'reviewed' && tabItems.length > 0 && (
        <div className="manage-ready-actions organic-panel">
          <p className="text-muted-sm">
            {tabItems.length} reviewed item{tabItems.length !== 1 ? 's' : ''}.
            Queue the whole batch for export, or select a subset.
            {selectedIds.size > 0 ? ` ${selectedIds.size} selected.` : ''}
          </p>
          <div className="manage-action-row">
            <button
              type="button"
              className="btn-ghost"
              onClick={toggleSelectAll}
              disabled={!pageItems.length}
            >
              {pageAllSelected ? 'Clear page' : 'Select page'}
            </button>
            {filteredItems.length > pageItems.length && (
              <button type="button" className="btn-ghost" onClick={selectAllMatching}>
                Select all {filteredItems.length} matching
              </button>
            )}
            <BulkTagSelect selectedItemIds={[...selectedIds]} />
            <button
              type="button"
              className="btn-secondary"
              onClick={handleLookupAgain}
              disabled={!selectedTabItems.length}
              title="Re-run the online lookup and repricing for the selected items"
            >
              Look up again
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => moveSelected(WORKFLOW_STATUS.Ready, 'Ready to export')}
              disabled={!selectedTabItems.length}
            >
              Queue selected ({selectedTabItems.length || 0})
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={handleQueueAllReviewedForExport}
              disabled={!reviewedAll.length}
            >
              Queue all for export ({reviewedAll.length})
            </button>
          </div>
        </div>
      )}

      {activeTab === 'ready' && tabItems.length > 0 && (
        <div className="manage-ready-actions organic-panel">
          <p className="text-muted-sm">
            {readyItems.length} item{readyItems.length !== 1 ? 's' : ''} ready to export.
            Open an item for a preview, or use Edit to move it back to Reviewed.
            {selectedIds.size > 0 ? ` ${selectedIds.size} selected.` : ''}
          </p>
          <div className="platform-picker">
            {MARKETPLACE_PLATFORMS.map(platform => (
              <label key={platform} className="platform-chip">
                <input
                  type="checkbox"
                  checked={selectedPlatforms.includes(platform)}
                  onChange={() => togglePlatform(platform)}
                />
                {MARKETPLACE_LABELS[platform]}
                {(platform === 'facebook' || platform === 'tcgplayer') && (
                  <span className="text-muted-sm"> (helper)</span>
                )}
              </label>
            ))}
          </div>
          <div className="manage-action-row">
            <button
              type="button"
              className="btn-ghost"
              onClick={toggleSelectAll}
              disabled={!pageItems.length}
            >
              {pageAllSelected ? 'Clear page' : 'Select page'}
            </button>
            {filteredItems.length > pageItems.length && (
              <button type="button" className="btn-ghost" onClick={selectAllMatching}>
                Select all {filteredItems.length} matching
              </button>
            )}
            <BulkTagSelect selectedItemIds={[...selectedIds]} />
            <button
              type="button"
              className="btn-secondary"
              onClick={() => moveSelected(WORKFLOW_STATUS.Reviewed, 'Reviewed')}
              disabled={!selectedTabItems.length}
            >
              Move back to Reviewed
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setExportOpen(true)}
              disabled={!exportTargets.length}
            >
              Export CSV ({exportTargets.length})
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => setConfirm({ kind: 'list-platforms' })}
              disabled={!exportTargets.length || !selectedPlatforms.length || busy}
            >
              {guidedOnlyPlatforms
                ? `Open listing helpers (${listTargets.length})`
                : `List on selected platforms (${listTargets.length})`}
            </button>
          </div>
        </div>
      )}

      {activeTab === 'live' && (
        <div className="manage-live-actions organic-panel">
          <div className="live-filter-row">
            {(
              [
                ['all', 'All'],
                ['listed', 'Marketplace'],
                ['csv', 'CSV exported'],
                ['sold', 'Sold'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`view-toggle-btn${liveFilter === id ? ' active' : ''}`}
                onClick={() => setLiveFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn-ghost"
            onClick={toggleSelectAll}
            disabled={!pageItems.length}
          >
            {pageAllSelected ? 'Clear page' : 'Select page'}
          </button>
          <BulkTagSelect selectedItemIds={[...selectedIds]} />
          <button type="button" className="btn-secondary" onClick={() => void handleRefreshLive()} disabled={busy}>
            Refresh status
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setConfirm({ kind: 'delist-sold' })}
            disabled={busy}
          >
            Delist sold items from other marketplaces
          </button>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => setConfirm({ kind: 'remove-sold' })}
            disabled={busy}
          >
            Remove sold from Mana Market
          </button>
          <button
            type="button"
            className="btn-danger-ghost"
            onClick={() => setConfirm({ kind: 'delete-selected' })}
            disabled={!selectedTabItems.length}
          >
            Delete selected ({selectedTabItems.length || 0})
          </button>
        </div>
      )}

      {showList && (
        <>
          <InventoryItemsView
            items={pageItems}
            viewMode={viewMode}
            onSelect={handleOpenItem}
            onRemove={id => setConfirm({ kind: 'remove-row', id })}
            selectable={canSelect}
            selectedIds={selectedIds}
            onToggleSelect={toggleSelect}
            onToggleSelectAll={toggleSelectAll}
            allowRemove={activeTab !== 'ready'}
            sortField={sortField}
            sortDir={sortDir}
            onSortChange={handleSortChange}
          />
          {filteredItems.length > PAGE_SIZE && (
            <div className="manage-pagination organic-panel">
              <span className="text-muted-sm">
                Showing {(safePage - 1) * PAGE_SIZE + 1}–
                {Math.min(safePage * PAGE_SIZE, filteredItems.length)} of {filteredItems.length}
              </span>
              <div className="manage-pagination-controls">
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  disabled={safePage <= 1}
                >
                  Previous
                </button>
                <span className="text-muted-sm">
                  Page {safePage} of {totalPages}
                </span>
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  disabled={safePage >= totalPages}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {selectedItem && (
        <UserItemModal
          item={selectedItem}
          readOnly={modalReadOnly}
          onClose={() => setSelectedItem(null)}
          onSave={handleSaveItem}
          onItemUpdated={setSelectedItem}
          onUnlockEdit={
            selectedItem.workflowStatus === WORKFLOW_STATUS.Ready
              ? handleUnlockReadyItem
              : undefined
          }
          navigation={
            selectedIndex >= 0
              ? {
                  index: selectedIndex,
                  total: filteredItems.length,
                  onPrev: () => goToAdjacentItem(-1),
                  onNext: () => goToAdjacentItem(1),
                  hasPrev: selectedIndex > 0,
                  hasNext: selectedIndex < filteredItems.length - 1,
                }
              : undefined
          }
          onDelete={
            modalReadOnly && selectedItem.workflowStatus === WORKFLOW_STATUS.Ready
              ? undefined
              : isItemListingLocked(selectedItem)
                ? undefined
                : () => setConfirm({ kind: 'delete-modal' })
          }
          saveAsDraftLabel={
            !modalReadOnly &&
            (selectedItem.workflowStatus === WORKFLOW_STATUS.Draft ||
              selectedItem.workflowStatus === WORKFLOW_STATUS.Reviewed)
              ? 'Save as draft'
              : undefined
          }
          onSaveAsDraft={
            modalReadOnly
              ? undefined
              : updates => {
                  updateItem(selectedItem.id, {
                    ...updates,
                    workflowStatus: WORKFLOW_STATUS.Draft,
                  });
                  setSelectedItem(null);
                }
          }
        />
      )}

      {exportOpen && (
        <CsvExportModal
          items={exportTargets}
          onClose={() => setExportOpen(false)}
          onExported={handleCsvExported}
        />
      )}

      {confirm && confirmCopy && (
        <ConfirmDialog
          title={confirmCopy.title}
          message={confirmCopy.message}
          confirmLabel={confirmCopy.confirmLabel}
          danger={confirmCopy.danger}
          busy={
            busy &&
            (confirm.kind === 'remove-sold' ||
              confirm.kind === 'list-platforms' ||
              confirm.kind === 'delist-sold')
          }
          onConfirm={() => void runConfirm()}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
