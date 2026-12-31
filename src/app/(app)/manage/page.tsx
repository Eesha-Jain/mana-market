'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BadgeCheck,
  Download,
  FilePen,
  FilterX,
  Inbox,
  Package,
  Plus,
  Radio,
  RefreshCw,
  Upload,
  MoreHorizontal,
} from 'lucide-react';
import { useInventory } from '@/contexts/InventoryContext';
import { useTags } from '@/contexts/TagsContext';
import { useToast } from '@/contexts/ToastContext';
import {
  LOOKUP_STATUS,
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
import { LookupProgressPanel } from '@/components/inventory/LookupProgressPanel';
import { ManageFilters } from '@/components/inventory/ManageFilters';
import { ManageLookupToolbar } from '@/components/inventory/ManageLookupToolbar';
import { DraftReviewQueue } from '@/components/inventory/DraftReviewQueue';
import type { InventorySortDir, InventorySortField } from '@/components/inventory/InventoryTable';
import type { TagFilterValue } from '@/components/inventory/TagFilter';
import { BulkTagSelect } from '@/components/inventory/BulkTagSelect';
import { BulkReviewSettings } from '@/components/inventory/BulkReviewSettings';
import { UserItemModal } from '@/components/inventory/UserItemModal';
import { CsvExportModal } from '@/components/upload/CsvExportModal';
import { useInventoryViewMode } from '@/hooks/useInventoryViewMode';
import { useManageViewState, type ManageTab } from '@/hooks/useManageViewState';
import { useManageSelection } from '@/hooks/useManageSelection';
import {
  filterByWorkflow,
  filterLiveItems,
  getItemTitle,
  getItemUpc,
  hasConfirmedListingPrice,
  isDraftUnrecognizedLookupCandidate,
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
import './workspace.css';

type ConfirmState =
  | { kind: 'delete-selected' }
  | { kind: 'remove-sold' }
  | { kind: 'remove-row'; id: string }
  | { kind: 'delete-modal' }
  | { kind: 'list-platforms' }
  | { kind: 'delist-sold' };

const TABLE_PAGE_SIZE = 50;
const CARD_PAGE_SIZE = 24;
const ICON_SIZE = 16;

const MANAGE_TAB_DEFS: {
  id: ManageTab;
  label: string;
}[] = [
  { id: 'draft', label: 'Draft' },
  { id: 'reviewed', label: 'Reviewed' },
  { id: 'ready', label: 'Ready' },
  { id: 'live', label: 'Live' },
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

/** Ambiguous / not found / missing condition, or draft still without a price. */
function itemNeedsAttention(item: UserItemWithCatalog): boolean {
  return (
    isItemNeedsAction(item) ||
    (item.workflowStatus === WORKFLOW_STATUS.Draft && !hasConfirmedListingPrice(item.price))
  );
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
  const {
    items,
    updateItem,
    applyReviewToItem,
    removeItem,
    refreshItems,
    requestLookupRetry,
    prioritizeLookup,
    isLoading,
  } = useInventory();
  const { getTagIdsForItem } = useTags();
  const toast = useToast();
  const { viewMode, setViewMode } = useInventoryViewMode();
  const pageSize = viewMode === 'cards' ? CARD_PAGE_SIZE : TABLE_PAGE_SIZE;
  const {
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
  } = useManageViewState();
  const [tagFilter, setTagFilter] = useState<TagFilterValue>('all');
  const [page, setPage] = useState(1);
  const [selectedItem, setSelectedItem] = useState<UserItemWithCatalog | null>(null);
  const [draftReviewMode, setDraftReviewMode] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selectedPlatforms, setSelectedPlatforms] = useState<MarketplacePlatform[]>([
    'ebay',
  ]);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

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
      return itemNeedsAttention(item);
    });
    return [...matched].sort((a, b) => compareItems(a, b, sortField, sortDir));
  }, [tabItems, searchQuery, sortField, sortDir, needsAttentionOnly, tagFilter, getTagIdsForItem]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredItems.slice(start, start + pageSize);
  }, [filteredItems, safePage, pageSize]);
  const {
    selectedIds,
    selectedItems: selectedTabItems,
    selectionBanner,
    clearSelection,
    toggleSelect,
    toggleSelectAll,
  } = useManageSelection({
    pageItems,
    filteredItems,
    page,
    resetKey: [activeTab, liveFilter, searchQuery, sortField, sortDir, needsAttentionOnly, tagFilter, viewMode].join('|'),
  });

  /** Count for the active tab only (not whole inventory). */
  const needsAttentionCount = useMemo(
    () => tabItems.filter(itemNeedsAttention).length,
    [tabItems],
  );

  const pricedDrafts = useMemo(
    () =>
      filterByWorkflow(items, WORKFLOW_STATUS.Draft).filter(i =>
        hasConfirmedListingPrice(i.price),
      ),
    [items],
  );

  const draftLookupRetryCandidates = useMemo(
    () => tabItems.filter(isDraftUnrecognizedLookupCandidate),
    [tabItems],
  );

  const noResultItems = useMemo(
    () =>
      items.filter(
        item =>
          item.lookupStatus === LOOKUP_STATUS.NotFound ||
          item.lookupStatus === LOOKUP_STATUS.Unavailable,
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
  }, [activeTab, liveFilter, searchQuery, sortField, sortDir, needsAttentionOnly, tagFilter, viewMode]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const readyItems = useMemo(
    () => filterByWorkflow(items, WORKFLOW_STATUS.Ready),
    [items],
  );

  const draftEligibleForReviewed = useMemo(
    () => selectedTabItems.filter(i => hasConfirmedListingPrice(i.price)),
    [selectedTabItems],
  );

  const selectedLiveReturnable = useMemo(
    () => selectedTabItems.filter(i => i.workflowStatus === WORKFLOW_STATUS.Listed),
    [selectedTabItems],
  );

  const selectedIndex = useMemo(() => {
    if (!selectedItem) return -1;
    return filteredItems.findIndex(i => i.id === selectedItem.id);
  }, [filteredItems, selectedItem]);

  const relatedItems = useMemo(() => {
    if (!selectedItem) return [];
    const upc = getItemUpc(selectedItem)?.replace(/^0+/, '');
    const title = getItemTitle(selectedItem).trim().toLowerCase();
    return items.filter(item => item.id !== selectedItem.id && (
      (upc && getItemUpc(item)?.replace(/^0+/, '') === upc) ||
      (title.length > 0 && getItemTitle(item).trim().toLowerCase() === title)
    )).slice(0, 8);
  }, [items, selectedItem]);

  // Keep the open modal in sync when a durable background lookup finishes.
  useEffect(() => {
    if (!selectedItem) return;
    const latest = items.find(i => i.id === selectedItem.id);
    if (!latest) {
      setSelectedItem(null);
      return;
    }
    if (
      latest.lookupStatus !== selectedItem.lookupStatus ||
      latest.query !== selectedItem.query ||
      latest.catalog?.id !== selectedItem.catalog?.id ||
      latest.catalog?.updatedAt !== selectedItem.catalog?.updatedAt
    ) {
      setSelectedItem(latest);
    }
  }, [items, selectedItem]);

  const setTab = (tab: ManageTab) => {
    setActiveTab(tab);
    clearSelection();
    setSelectedItem(null);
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

  const handleQueueReviewedForExport = () => {
    const targets = selectedTabItems.length ? selectedTabItems : reviewedAll;
    if (!targets.length) {
      toast.info('No reviewed items to queue.');
      return;
    }
    for (const item of targets) {
      updateItem(item.id, { workflowStatus: WORKFLOW_STATUS.Ready });
    }
    toast.success(
      `Queued ${targets.length} reviewed item${targets.length !== 1 ? 's' : ''} for export.`,
    );
    clearSelection();
    setTab('ready');
  };

  const handleLookupAgain = async () => {
    if (!selectedTabItems.length) return;
    try {
      await requestLookupRetry(selectedTabItems.map(i => i.id), { prioritize: true });
      toast.info(
        `Looking up ${selectedTabItems.length} item${selectedTabItems.length !== 1 ? 's' : ''} again…`,
      );
      clearSelection();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not queue those lookups.');
    }
  };

  const handleLookupAllItems = async () => {
    if (!tabItems.length) return;
    try {
      await requestLookupRetry(tabItems.map(item => item.id));
      toast.info(`Queued a fresh lookup for all ${tabItems.length} items in this tab.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not queue inventory lookups.');
    }
  };

  const handleLookupNoResultItems = async () => {
    if (!noResultItems.length) return;
    try {
      await requestLookupRetry(noResultItems.map(item => item.id), { prioritize: true });
      toast.info(`Queued a fresh lookup for ${noResultItems.length} items without a result.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not queue no-result items.');
    }
  };

  const handleLookupUnrecognizedDrafts = async () => {
    if (!draftLookupRetryCandidates.length) return;
    try {
      await requestLookupRetry(draftLookupRetryCandidates.map(i => i.id), { prioritize: true });
      toast.info(
        `Retrying lookup for ${draftLookupRetryCandidates.length} draft${
          draftLookupRetryCandidates.length !== 1 ? 's' : ''
        } again…`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not queue draft lookups.');
    }
  };

  const handleOpenItem = (item: UserItemWithCatalog) => {
    void prioritizeLookup(item.id).catch(error => {
      toast.error(error instanceof Error ? error.message : 'Could not prioritize this lookup.');
    });
    setSelectedItem(item);
  };

  const modalReadOnly =
    !!selectedItem &&
    (selectedItem.workflowStatus === WORKFLOW_STATUS.Ready || isItemListingLocked(selectedItem));

  const handleSaveItem = async (updates: Partial<UserItemWithCatalog>) => {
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

    await applyReviewToItem(selectedItem.id, { ...updates, workflowStatus: nextStatus });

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

  const handleMoveLiveBackToReady = () => {
    const targets = selectedLiveReturnable;
    if (!targets.length) {
      toast.info('Select live listings to move back. Sold items stay on Live.');
      return;
    }
    for (const item of targets) {
      updateItem(item.id, { workflowStatus: WORKFLOW_STATUS.Ready });
    }
    const skippedSold = selectedTabItems.length - targets.length;
    toast.success(
      skippedSold > 0
        ? `Moved ${targets.length} item${targets.length !== 1 ? 's' : ''} to Ready to export. Sold items stayed on Live.`
        : `Moved ${targets.length} item${targets.length !== 1 ? 's' : ''} to Ready to export`,
    );
    clearSelection();
  };

  const handleReturnOpenLiveItemToReady = () => {
    if (!selectedItem || selectedItem.workflowStatus !== WORKFLOW_STATUS.Listed) return;
    updateItem(selectedItem.id, { workflowStatus: WORKFLOW_STATUS.Ready });
    setSelectedItem(prev =>
      prev ? { ...prev, workflowStatus: WORKFLOW_STATUS.Ready } : null,
    );
    toast.info('Moved back to Ready to export.');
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
  const hasManaMarketPlatform = selectedPlatforms.includes('mana_market');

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
        } else if (hasManaMarketPlatform) {
          toast.success(`Published ${listed} item(s) on Mana Market`);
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
    (searchQuery.trim().length > 0 || needsAttentionOnly || tagFilter !== 'all');

  const statusCountLabel =
    filteredItems.length === tabItems.length
      ? `${filteredItems.length} item${filteredItems.length !== 1 ? 's' : ''}`
      : `${filteredItems.length} of ${tabItems.length}`;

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
          <h1 className="page-title">
            Manage Items
            <span className="manage-total-meta">
              {isLoading ? '· …' : `· ${workflowCounts.total}`}
            </span>
          </h1>
          <p className="page-subtitle">Review, queue, export, or list.</p>
        </div>
        <Link href="/upload" className="btn-primary">
          <Plus size={ICON_SIZE} strokeWidth={2} aria-hidden="true" />
          Upload items
        </Link>
      </div>

      <nav className="manage-stages" aria-label="Inventory stages">
        <TabBar tabs={manageTabs} active={activeTab} onChange={setTab} />
      </nav>

      <ManageFilters
        activeTab={activeTab}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        needsAttentionOnly={needsAttentionOnly}
        onToggleNeedsAttention={() => setNeedsAttentionOnly(value => !value)}
        needsAttentionCount={needsAttentionCount}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        tagFilter={tagFilter}
        onTagFilterChange={setTagFilter}
        sortField={sortField}
        sortDir={sortDir}
        onSortChange={(field, dir) => { setSortField(field); setSortDir(dir); }}
      />

      {!isLoading && (
        <LookupProgressPanel items={items} tools={
          <ManageLookupToolbar
            selectedCount={selectedTabItems.length}
            totalCount={tabItems.length}
            scopeLabel={MANAGE_TAB_DEFS.find(tab => tab.id === activeTab)?.label ?? 'this tab'}
            noResultCount={noResultItems.length}
            disabled={isLoading}
            onLookupSelected={() => void handleLookupAgain()}
            onLookupAll={() => void handleLookupAllItems()}
            onRetryNoResult={() => void handleLookupNoResultItems()}
          />
        } />
      )}

      {isLoading && (
        <div className="manage-skeleton organic-panel" aria-busy="true" aria-label="Loading inventory">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="manage-skeleton-row" />
          ))}
        </div>
      )}

      {!isLoading && activeTab === 'draft' && tabItems.length === 0 && !draftReviewMode && (
        <div className="empty-state organic-panel">
          <span className="empty-state-icon" aria-hidden="true">
            <FilePen size={28} strokeWidth={1.75} />
          </span>
          <h2>No drafts yet</h2>
          <p>Upload inventory to start reviewing prices.</p>
          <Link href="/upload" className="btn-primary">
            <Upload size={ICON_SIZE} strokeWidth={2} aria-hidden="true" />
            Go to Upload
          </Link>
        </div>
      )}

      {!isLoading && activeTab === 'reviewed' && tabItems.length === 0 && (
        <div className="empty-state organic-panel">
          <span className="empty-state-icon" aria-hidden="true">
            <BadgeCheck size={28} strokeWidth={1.75} />
          </span>
          <h2>No reviewed items</h2>
          <p>Confirm a price on drafts to move them here.</p>
          <button type="button" className="btn-secondary" onClick={() => setTab('draft')}>
            <FilePen size={ICON_SIZE} strokeWidth={2} aria-hidden="true" />
            View Draft
          </button>
        </div>
      )}

      {!isLoading && activeTab === 'ready' && tabItems.length === 0 && (
        <div className="empty-state organic-panel">
          <span className="empty-state-icon" aria-hidden="true">
            <Package size={28} strokeWidth={1.75} />
          </span>
          <h2>Nothing ready to export</h2>
          <p>Queue reviewed items when you are ready to export or list.</p>
          <button type="button" className="btn-secondary" onClick={() => setTab('reviewed')}>
            <BadgeCheck size={ICON_SIZE} strokeWidth={2} aria-hidden="true" />
            View Reviewed
          </button>
        </div>
      )}

      {!isLoading && activeTab === 'live' && tabItems.length === 0 && (
        <div className="empty-state organic-panel">
          <span className="empty-state-icon" aria-hidden="true">
            <Radio size={28} strokeWidth={1.75} />
          </span>
          <h2>No live listings</h2>
          <p>
            {liveFilter === 'all'
              ? 'Exported or marketplace-listed items show up here.'
              : 'No items match this live filter.'}
          </p>
          <button type="button" className="btn-secondary" onClick={() => setTab('ready')}>
            <Package size={ICON_SIZE} strokeWidth={2} aria-hidden="true" />
            View Ready to export
          </button>
        </div>
      )}

      {showSearchEmpty && !(activeTab === 'draft' && draftReviewMode) && (
        <div className="empty-state organic-panel">
          <span className="empty-state-icon" aria-hidden="true">
            <Inbox size={28} strokeWidth={1.75} />
          </span>
          <h2>No matching items</h2>
          <p>
            {needsAttentionOnly
              ? 'Nothing in this tab needs attention right now.'
              : 'Try a different title, UPC, SKU, or reference ID.'}
          </p>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              setSearchQuery('');
              setNeedsAttentionOnly(false);
              setTagFilter('all');
            }}
          >
            <FilterX size={ICON_SIZE} strokeWidth={2} aria-hidden="true" />
            Clear filters
          </button>
        </div>
      )}

      {tabItems.length > 0 && (
        <section className="manage-workspace" aria-label="Current stage actions">
          <div className="manage-workspace-heading">
            <div>
              <h2>{activeTab === 'draft' ? 'Drafts' : activeTab === 'reviewed' ? 'Reviewed items' : activeTab === 'ready' ? 'Ready to export' : 'Live listings'}</h2>
              <p className="text-muted-sm">{statusCountLabel}</p>
            </div>
            <div className="manage-workspace-actions">
              {activeTab === 'draft' && !selectedTabItems.length && (
                <button type="button" className="btn-primary" onClick={() => setDraftReviewMode(value => !value)}>
                  {draftReviewMode ? 'Exit review' : `Review next${filteredItems.length ? ` · ${filteredItems.length}` : ''}`}
                </button>
              )}
              {activeTab === 'reviewed' && (
                <button type="button" className="btn-primary" onClick={handleQueueReviewedForExport}>
                  {selectedTabItems.length
                    ? `Queue ${selectedTabItems.length} selected for export`
                    : `Queue all ${reviewedAll.length} reviewed items`}
                </button>
              )}
              {activeTab === 'ready' && (
                <button type="button" className="btn-primary" onClick={() => setExportOpen(true)} disabled={!exportTargets.length}>
                  <Download size={ICON_SIZE} aria-hidden="true" />
                  Export CSV · {exportTargets.length}
                </button>
              )}
              {activeTab === 'live' && (
                <button type="button" className="btn-secondary manage-refresh-button" onClick={() => void handleRefreshLive()} disabled={busy} aria-label="Refresh live listing status" title="Refresh live listing status">
                  <RefreshCw size={ICON_SIZE} aria-hidden="true" className={busy ? 'is-spinning' : undefined} />
                </button>
              )}
              {activeTab === 'draft' && (
                <details className="manage-action-menu">
                  <summary>More actions</summary>
                  <div className="manage-menu-content">
                    <button type="button" onClick={handleQueuePricedDraftsForExport} disabled={!pricedDrafts.length}>
                      Queue all priced drafts ({pricedDrafts.length})
                    </button>
                    {draftLookupRetryCandidates.length > 0 && (
                      <button type="button" onClick={() => void handleLookupUnrecognizedDrafts()}>
                        Retry unrecognized drafts ({draftLookupRetryCandidates.length})
                      </button>
                    )}
                  </div>
                </details>
              )}
              {activeTab === 'ready' && (
                <details className="manage-action-menu">
                  <summary><MoreHorizontal size={16} aria-hidden="true" /> More actions</summary>
                  <div className="manage-menu-content">
                    <p className="text-muted-sm">Choose destinations for {exportTargets.length} {selectedTabItems.length ? 'selected' : 'ready'} items.</p>
                    <div className="platform-picker">
                      {MARKETPLACE_PLATFORMS.map(platform => (
                        <label key={platform} className="platform-chip">
                          <input type="checkbox" checked={selectedPlatforms.includes(platform)} onChange={() => togglePlatform(platform)} />
                          {MARKETPLACE_LABELS[platform]}
                        </label>
                      ))}
                    </div>
                    <button type="button" className="btn-primary" onClick={() => setConfirm({ kind: 'list-platforms' })}
                      disabled={!exportTargets.length || !selectedPlatforms.length || busy}>
                      {guidedOnlyPlatforms ? 'Open listing helpers' : 'Review listing destinations'}
                    </button>
                  </div>
                </details>
              )}
              {activeTab === 'live' && (
                <details className="manage-action-menu">
                  <summary><MoreHorizontal size={16} aria-hidden="true" /> More actions</summary>
                  <div className="manage-menu-content">
                    <button type="button" onClick={() => setConfirm({ kind: 'remove-sold' })} disabled={busy}>Remove sold items</button>
                    <button type="button" onClick={() => setConfirm({ kind: 'delist-sold' })} disabled={busy}>Delist sold elsewhere</button>
                  </div>
                </details>
              )}
            </div>
          </div>
          {activeTab === 'live' && (
            <div className="live-filter-row" role="group" aria-label="Live listing filter">
              {([['all', 'All'], ['listed', 'Marketplace'], ['csv', 'CSV exported'], ['sold', 'Sold']] as const).map(([id, label]) => (
                <button key={id} type="button" aria-pressed={liveFilter === id}
                  className={'view-toggle-btn' + (liveFilter === id ? ' active' : '')} onClick={() => setLiveFilter(id)}>{label}</button>
              ))}
            </div>
          )}
          {selectedTabItems.length > 0 && (
            <div className="manage-selection-actions">
              {selectionBanner}
              <div className="manage-selection-toolbar">
                {activeTab === 'draft' && (
                  <button type="button" className="btn-primary" onClick={handleMoveDraftToReviewed} disabled={!draftEligibleForReviewed.length}>
                    {draftEligibleForReviewed.length
                      ? `Move ${draftEligibleForReviewed.length} eligible to Reviewed`
                      : 'No selected drafts ready to move'}
                  </button>
                )}
                {activeTab === 'live' && (
                  <button type="button" className="btn-primary" onClick={handleMoveLiveBackToReady} disabled={!selectedLiveReturnable.length}>
                    Move {selectedLiveReturnable.length} listed items to Ready
                  </button>
                )}
                <details className="manage-action-menu manage-selection-menu">
                  <summary><MoreHorizontal size={16} aria-hidden="true" /> More actions</summary>
                  <div className="manage-menu-content">
                    <BulkTagSelect selectedItemIds={[...selectedIds]} />
                    {(activeTab === 'draft' || activeTab === 'reviewed') && <BulkReviewSettings
                      key={[...selectedIds].sort().join('|')}
                      items={selectedTabItems}
                      onUpdate={async (item, updates) => { await applyReviewToItem(item.id, updates); }}
                    />}
                    {activeTab === 'draft' && <>
                      <button type="button" onClick={() => void handleLookupAgain()}>Look up {selectedTabItems.length} selected</button>
                    </>}
                    {activeTab === 'reviewed' && (
                      <button type="button" onClick={() => moveSelected(WORKFLOW_STATUS.Draft, 'Draft')}>
                        Move {selectedTabItems.length} selected to Draft
                      </button>
                    )}
                    {activeTab === 'ready' && (
                      <button type="button" onClick={() => moveSelected(WORKFLOW_STATUS.Reviewed, 'Reviewed')}>
                        Move {selectedTabItems.length} selected to Reviewed
                      </button>
                    )}
                    {activeTab !== 'ready' && (
                      <button type="button" className="manage-menu-danger" onClick={() => setConfirm({ kind: 'delete-selected' })}>
                        Delete {selectedTabItems.length} selected
                      </button>
                    )}
                  </div>
                </details>
              </div>
            </div>
          )}
        </section>
      )}

      {activeTab === 'draft' && draftReviewMode && !isLoading && (
        <DraftReviewQueue
          key={JSON.stringify([searchQuery, tagFilter, needsAttentionOnly])}
          scope={JSON.stringify([searchQuery, tagFilter, needsAttentionOnly])}
          onExit={() => setDraftReviewMode(false)}
          items={filteredItems}
          onEdit={handleOpenItem}
          onAccept={async (item, updates) => {
            await applyReviewToItem(item.id, { ...updates, workflowStatus: WORKFLOW_STATUS.Reviewed });
          }}
          onSaveDraft={(item, updates) => applyReviewToItem(item.id, { ...updates, workflowStatus: WORKFLOW_STATUS.Draft })}
          onUndoAccept={async item => {
            await applyReviewToItem(item.id, {
              price: item.price, condition: item.condition, quantity: item.quantity,
              pricingMode: item.pricingMode, workflowStatus: WORKFLOW_STATUS.Draft,
            });
          }}
        />
      )}

      {showList && !(activeTab === 'draft' && draftReviewMode) && (
        <>
          <InventoryItemsView
            items={pageItems}
            viewMode={viewMode}
            onSelect={handleOpenItem}
            onRemove={id => setConfirm({ kind: 'remove-row', id })}
            onUpdate={activeTab === 'draft' || activeTab === 'reviewed'
              ? async (item, updates) => { await applyReviewToItem(item.id, updates); }
              : undefined}
            selectable={canSelect}
            selectedIds={selectedIds}
            onToggleSelect={toggleSelect}
            onToggleSelectAll={toggleSelectAll}
            allowRemove={activeTab !== 'ready'}
            sortField={sortField}
            sortDir={sortDir}
            onSortChange={handleSortChange}
          />
          {filteredItems.length > pageSize && (
            <div className="manage-pagination">
              <span className="text-muted-sm">
                Showing {(safePage - 1) * pageSize + 1}–
                {Math.min(safePage * pageSize, filteredItems.length)} of {filteredItems.length}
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
          relatedItems={relatedItems}
          onOpenRelated={handleOpenItem}
          readOnly={modalReadOnly}
          onClose={() => setSelectedItem(null)}
          onSave={handleSaveItem}
          onItemUpdated={setSelectedItem}
          onUnlockEdit={
            selectedItem.workflowStatus === WORKFLOW_STATUS.Ready
              ? handleUnlockReadyItem
              : undefined
          }
          onReturnToReady={
            selectedItem.workflowStatus === WORKFLOW_STATUS.Listed
              ? handleReturnOpenLiveItemToReady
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
              : async updates => {
                  await applyReviewToItem(selectedItem.id, {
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
