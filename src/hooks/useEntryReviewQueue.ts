'use client';

import { useRef, useState } from 'react';
import type {
  ItemCondition,
  ItemSource,
  LookupStatus,
  PricingMode,
  Product,
  UserItemWithCatalog,
  WorkflowStatus,
} from '@/types';
import { LOOKUP_STATUS, WORKFLOW_STATUS } from '@/types';
import type { EntryReviewDraft } from '@/utils/review';
import {
  buildEntryProductReviewData,
  resolveConfirmedPricing,
  type ProductReviewConfirmPayload,
  type ProductReviewData,
} from '@/utils/review';
import { lookupStatusFromMatch } from '@/utils/items';
import { calculateDraftPrice } from '@/utils/pricing';

interface QueuedEntry extends EntryReviewDraft {
  itemId: string;
}

interface UseEntryReviewQueueOptions {
  addItem: (
    query: string,
    source?: ItemSource,
    overrides?: Partial<UserItemWithCatalog> & { product?: Product },
  ) => Promise<UserItemWithCatalog>;
  applyReviewToItem: (
    id: string,
    updates: Partial<UserItemWithCatalog> & { product?: Product },
  ) => Promise<UserItemWithCatalog>;
  removeItem: (id: string) => void;
  /** Surfaces failures that would otherwise be silent, e.g. a toast. */
  onError?: (message: string) => void;
  /** Pricing defaults from user settings, used when saving un-reviewed drafts. */
  draftPricing?: { pricingMode: PricingMode; percentBelow: number };
}

const FALLBACK_DRAFT_PRICING = { pricingMode: 'market' as const, percentBelow: 10 };

function productFromReviewData(data: ProductReviewData | null): Product | null {
  if (!data) return null;
  return data.matchedProduct ?? data.suggestedProduct ?? data.ambiguousResults?.[0] ?? null;
}

function lookupStatusFromReviewData(data: ProductReviewData | null): LookupStatus {
  if (!data) return LOOKUP_STATUS.Idle;
  if (data.ambiguousResults?.length && !data.matchedProduct && !data.suggestedProduct) {
    return LOOKUP_STATUS.Ambiguous;
  }
  return lookupStatusFromMatch(!!productFromReviewData(data));
}

function stubOverridesFromDraft(
  draft: EntryReviewDraft,
  pricing: { pricingMode: PricingMode; percentBelow: number },
) {
  return {
    originalUpc: draft.originalUpc ?? null,
    originalSku: draft.originalSku ?? null,
    originalInput: draft.originalInput || null,
    quantity: draft.quantity,
    condition: draft.condition,
    notes: draft.description,
    customDescription: draft.description || null,
    customTitle: draft.query || null,
    pricingMode: draft.manualPrice > 0 ? ('manual' as const) : pricing.pricingMode,
    percentBelow: pricing.percentBelow,
    price: draft.manualPrice > 0 ? draft.manualPrice : 0,
    workflowStatus: WORKFLOW_STATUS.Draft,
    lookupStatus: LOOKUP_STATUS.Idle,
  };
}

function reviewUpdatesFromPayload(
  payload: ProductReviewConfirmPayload,
  workflowStatus: WorkflowStatus,
  price: number,
) {
  return {
    query: payload.query,
    customTitle: payload.customTitle,
    customDescription: payload.customDescription,
    originalUpc: payload.originalUpc,
    originalSku: payload.originalSku,
    quantity: payload.quantity,
    condition: payload.condition,
    pricingMode: payload.pricingMode,
    percentBelow: payload.percentBelow,
    price,
    pricingSource: payload.pricingSource ?? 'amazon',
    selectedMarketPriceSource: payload.selectedMarketPriceSource,
    photoUrl: payload.photoUrl,
    userImageUrl: payload.userImageUrl,
    preferredImageSource: payload.preferredImageSource,
    imageUrl: payload.selectedImageUrls?.[0] ?? payload.selectedImageUrl ?? null,
    imageUrls:
      payload.selectedImageUrls ??
      (payload.selectedImageUrl ? [payload.selectedImageUrl] : []),
    lookupStatus: lookupStatusFromMatch(!!payload.product),
    product: payload.product,
    category: payload.category,
    notes: payload.notes ?? '',
    workflowStatus,
  };
}

export function useEntryReviewQueue({
  addItem,
  applyReviewToItem,
  removeItem,
  onError,
  draftPricing = FALLBACK_DRAFT_PRICING,
}: UseEntryReviewQueueOptions) {
  const [entryQueue, setEntryQueue] = useState<QueuedEntry[]>([]);
  const [entryIndex, setEntryIndex] = useState(0);
  const [entryReviewActive, setEntryReviewActive] = useState(false);
  const [entryReviewData, setEntryReviewData] = useState<ProductReviewData | null>(null);
  const [entryLookupLoading, setEntryLookupLoading] = useState(false);
  const [entrySavingRemaining, setEntrySavingRemaining] = useState(false);
  const [entryBootstrapping, setEntryBootstrapping] = useState(false);
  const [draftImportProgress, setDraftImportProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);

  const entryQueueRef = useRef(entryQueue);
  const entryIndexRef = useRef(entryIndex);
  const entryReviewActiveRef = useRef(entryReviewActive);
  const entryReviewDataRef = useRef(entryReviewData);
  const bootstrapGenerationRef = useRef(0);
  entryQueueRef.current = entryQueue;
  entryIndexRef.current = entryIndex;
  entryReviewActiveRef.current = entryReviewActive;
  entryReviewDataRef.current = entryReviewData;

  const finishEntryQueue = () => {
    bootstrapGenerationRef.current += 1;
    setEntryQueue([]);
    setEntryIndex(0);
    setEntryReviewActive(false);
    setEntryReviewData(null);
    setEntryLookupLoading(false);
    setEntrySavingRemaining(false);
    setEntryBootstrapping(false);
  };

  const processEntryDraftAt = async (
    index: number,
    drafts = entryQueueRef.current,
    options: { forceRefresh?: boolean } = {},
  ) => {
    const draft = drafts[index];
    if (!draft) {
      finishEntryQueue();
      return;
    }

    // Keep prior review data mounted during refresh so the form is not torn down.
    // Confirm/skip/advance clear data explicitly when moving to another entry.
    setEntryLookupLoading(true);
    try {
      const data = await buildEntryProductReviewData(draft, options);
      setEntryReviewData(data);
    } finally {
      setEntryLookupLoading(false);
    }
  };

  const refreshCurrentEntryLookup = (queryOverride?: string) => {
    if (!entryReviewActiveRef.current) return;
    const index = entryIndexRef.current;
    const draft = entryQueueRef.current[index];
    if (!draft) return;

    const trimmed = queryOverride?.trim();
    if (trimmed && trimmed !== draft.query) {
      const updated: QueuedEntry = { ...draft, query: trimmed };
      const nextQueue = entryQueueRef.current.map((entry, i) => (i === index ? updated : entry));
      entryQueueRef.current = nextQueue;
      setEntryQueue(nextQueue);
      void applyReviewToItem(draft.itemId, { query: trimmed }).catch(() => {
        // Lookup still proceeds with the in-memory query even if persist fails.
      });
      void processEntryDraftAt(index, nextQueue, { forceRefresh: true });
      return;
    }

    void processEntryDraftAt(index, entryQueueRef.current, { forceRefresh: true });
  };

  const startEntryReview = (drafts: EntryReviewDraft[]) => {
    if (!drafts.length || entryReviewActiveRef.current || entryBootstrapping) return;

    const generation = ++bootstrapGenerationRef.current;
    setEntryBootstrapping(true);
    setEntryReviewActive(true);
    setEntryIndex(0);
    setEntryQueue([]);
    setEntryReviewData(null);

    void (async () => {
      const queued: QueuedEntry[] = [];
      try {
        for (const draft of drafts) {
          if (bootstrapGenerationRef.current !== generation) {
            for (const entry of queued) removeItem(entry.itemId);
            return;
          }
          const item = await addItem(
            draft.query,
            draft.source,
            stubOverridesFromDraft(draft, draftPricing),
          );
          queued.push({ ...draft, itemId: item.id });
        }
        if (bootstrapGenerationRef.current !== generation) {
          for (const entry of queued) removeItem(entry.itemId);
          return;
        }
        setEntryQueue(queued);
        entryQueueRef.current = queued;
        setEntryBootstrapping(false);
        await processEntryDraftAt(0, queued);
      } catch (err) {
        if (bootstrapGenerationRef.current !== generation) {
          for (const entry of queued) removeItem(entry.itemId);
          return;
        }
        for (const entry of queued) {
          removeItem(entry.itemId);
        }
        finishEntryQueue();
        onError?.(
          err instanceof Error ? err.message : 'Could not start the review. Nothing was saved.',
        );
      }
    })();
  };

  const advanceEntryQueue = () => {
    const nextIndex = entryIndexRef.current + 1;
    if (nextIndex >= entryQueueRef.current.length) {
      finishEntryQueue();
      return;
    }
    setEntryIndex(nextIndex);
    void processEntryDraftAt(nextIndex);
  };

  const persistConfirm = async (
    payload: ProductReviewConfirmPayload,
    leaveAsDraft: boolean,
  ) => {
    const current = entryQueueRef.current[entryIndexRef.current];
    if (!current) return;

    const { price, workflowStatus } = resolveConfirmedPricing(payload, leaveAsDraft);
    await applyReviewToItem(
      current.itemId,
      reviewUpdatesFromPayload(payload, workflowStatus, price),
    );
  };

  const handleConfirmEntry = (payload: ProductReviewConfirmPayload, leaveAsDraft = false) => {
    void persistConfirm(payload, leaveAsDraft)
      .then(() => {
        setEntryReviewData(null);
        advanceEntryQueue();
      })
      // Staying on the current entry keeps the user's edits so they can retry.
      .catch((err: unknown) => {
        onError?.(err instanceof Error ? err.message : 'Could not save this item.');
      });
  };

  const handleSkipEntry = () => {
    setEntryReviewData(null);
    advanceEntryQueue();
  };

  const entrySavingRef = useRef(false);

  /**
   * Look each stubbed draft up and save it as a Draft without opening review.
   * Shared by "finish later" and "Import as drafts"; one row failing does not
   * abandon the rest.
   */
  const enrichQueuedDrafts = async (
    queued: QueuedEntry[],
    options: { firstReviewData?: ProductReviewData | null } = {},
  ): Promise<{ saved: number; failed: number }> => {
    let saved = 0;
    let failed = 0;

    for (let i = 0; i < queued.length; i++) {
      const draft = queued[i]!;
      setDraftImportProgress({ done: i, total: queued.length });

      const reviewData =
        i === 0 && options.firstReviewData
          ? options.firstReviewData
          : await buildEntryProductReviewData(draft).catch(() => null);

      const product = productFromReviewData(reviewData);
      const isManual = draft.manualPrice > 0;
      const price = isManual
        ? draft.manualPrice
        : calculateDraftPrice(product?.marketPrice ?? null, {
            pricingMode: draftPricing.pricingMode,
            percentBelow: draftPricing.percentBelow,
            manualPrice: 0,
          }) ?? 0;

      try {
        await applyReviewToItem(draft.itemId, {
          originalUpc: draft.originalUpc ?? null,
          originalSku: draft.originalSku ?? null,
          quantity: draft.quantity,
          condition: draft.condition,
          notes: draft.description,
          customDescription: draft.description || null,
          pricingMode: isManual ? 'manual' : draftPricing.pricingMode,
          percentBelow: draftPricing.percentBelow,
          price,
          lookupStatus: lookupStatusFromReviewData(reviewData),
          product: product ?? undefined,
          workflowStatus: WORKFLOW_STATUS.Draft,
        });
        saved += 1;
      } catch {
        failed += 1;
      }
    }

    setDraftImportProgress(null);
    return { saved, failed };
  };

  /** Close the batch: enrich remaining drafts (already stubbed), keep as draft. */
  const handleExitSaveRemaining = async (): Promise<number> => {
    if (entrySavingRef.current) return 0;

    const drafts = entryQueueRef.current;
    const startIndex = entryIndexRef.current;
    const remaining = drafts.slice(startIndex);
    if (!remaining.length) {
      finishEntryQueue();
      return 0;
    }

    entrySavingRef.current = true;
    const currentReview = entryReviewDataRef.current;
    setEntrySavingRemaining(true);
    setEntryLookupLoading(false);
    setEntryReviewData(null);

    try {
      const { saved, failed } = await enrichQueuedDrafts(remaining, {
        firstReviewData: currentReview,
      });
      if (failed > 0) {
        onError?.(`${failed} of ${remaining.length} items could not be saved.`);
      }
      return saved;
    } finally {
      entrySavingRef.current = false;
      finishEntryQueue();
    }
  };

  /**
   * Import rows straight to Draft, skipping the review modal entirely.
   * Stubs stay Idle so the durable lookup worker picks them up in the background —
   * no sequential Amazon enrich during import.
   * Returns how many stubs were created so the caller can toast.
   */
  const importEntriesAsDrafts = async (
    drafts: EntryReviewDraft[],
  ): Promise<{ saved: number; failed: number; failedIndices: number[] }> => {
    if (!drafts.length || entrySavingRef.current || entryReviewActiveRef.current) {
      return { saved: 0, failed: 0, failedIndices: [] };
    }

    entrySavingRef.current = true;
    setDraftImportProgress({ done: 0, total: drafts.length });

    let saved = 0;
    const failedIndices: number[] = [];
    let nextIndex = 0;
    let done = 0;
    try {
      const worker = async () => {
        while (nextIndex < drafts.length) {
          const i = nextIndex++;
          const draft = drafts[i]!;
          try {
            await addItem(draft.query, draft.source, stubOverridesFromDraft(draft, draftPricing));
            saved += 1;
          } catch {
            failedIndices.push(i);
          }
          done += 1;
          setDraftImportProgress({ done, total: drafts.length });
        }
      };
      await Promise.all(Array.from({ length: Math.min(4, drafts.length) }, worker));
      return { saved, failed: failedIndices.length, failedIndices: failedIndices.sort((a, b) => a - b) };
    } finally {
      entrySavingRef.current = false;
      setDraftImportProgress(null);
    }
  };

  /** Cancel without reviewing further. Deletes stubs only when none were advanced. */
  const handleCancelQueue = () => {
    const queue = entryQueueRef.current;
    const index = entryIndexRef.current;
    // Single-item cancel, or cancel before any confirm: remove untouched stubs from here on.
    for (let i = index; i < queue.length; i++) {
      const entry = queue[i];
      if (entry) removeItem(entry.itemId);
    }
    finishEntryQueue();
  };

  /** Abort bootstrap (Cancel while creating drafts) or cancel the open review queue. */
  const handleAbortBootstrapOrCancel = () => {
    if (entryBootstrapping) {
      bootstrapGenerationRef.current += 1;
      for (const entry of entryQueueRef.current) {
        removeItem(entry.itemId);
      }
      finishEntryQueue();
      return;
    }
    handleCancelQueue();
  };

  /** Apply a condition to every queued draft after the current one (stubs + in-memory). */
  const applyConditionToRemaining = (condition: ItemCondition) => {
    const index = entryIndexRef.current;
    const next = entryQueueRef.current.map((entry, i) =>
      i > index ? { ...entry, condition } : entry,
    );
    entryQueueRef.current = next;
    setEntryQueue(next);

    for (let i = index + 1; i < next.length; i++) {
      const entry = next[i];
      if (!entry) continue;
      void applyReviewToItem(entry.itemId, { condition }).catch((err: unknown) => {
        onError?.(err instanceof Error ? err.message : 'Could not update remaining condition.');
      });
    }
  };

  const entryBatchLabel =
    entryReviewActive && entryQueue.length > 1
      ? `Entry ${entryIndex + 1} of ${entryQueue.length}`
      : undefined;

  const entryBatchProgress =
    entryReviewActive && entryQueue.length > 1
      ? {
          current: entryIndex + 1,
          total: entryQueue.length,
          remaining: entryQueue.length - entryIndex - 1,
        }
      : undefined;

  const currentDraft = entryReviewActive ? entryQueue[entryIndex] ?? null : null;
  const remainingCount = entryReviewActive
    ? Math.max(0, entryQueue.length - entryIndex)
    : 0;

  return {
    entryReviewActive,
    entryReviewData,
    entryLookupLoading: entryLookupLoading || entryBootstrapping,
    entrySavingRemaining,
    entryBootstrapping,
    entryBatchLabel,
    entryBatchProgress,
    remainingCount,
    currentDraft,
    entryIndex,
    draftImportProgress,
    startEntryReview,
    importEntriesAsDrafts,
    refreshCurrentEntryLookup,
    handleConfirmEntry,
    handleSkipEntry,
    handleExitSaveRemaining,
    handleCancelQueue,
    handleAbortBootstrapOrCancel,
    applyConditionToRemaining,
  };
}
