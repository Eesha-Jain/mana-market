'use client';

import { useEffect, useRef, useState } from 'react';
import type { ItemCondition, Product } from '@/types';
import { toastReviewMessage, useToast } from '@/contexts/ToastContext';
import { BatchProgressBanner } from '@/components/review/BatchProgressBanner';
import { BatchExitActions } from '@/components/review/BatchExitActions';
import { AmbiguousModal } from '@/components/review/AmbiguousModal';
import { ItemModalReview } from '@/components/listings/ItemModalReview';
import { Modal } from '@/components/ui/Modal';
import {
  needsProductDisambiguation,
  withSelectedProduct,
  type ProductReviewConfirmPayload,
  type ProductReviewData,
} from '@/utils/review';

interface ProductReviewFlowProps {
  data: ProductReviewData | null;
  loading?: boolean;
  loadingMessage?: string;
  onConfirm: (payload: ProductReviewConfirmPayload, leaveAsDraft?: boolean) => void;
  /** Re-fetch Amazon / UPC match for the current review (optional custom query). */
  onRefreshLookup?: (query?: string) => void;
  /** X / overlay — exit the whole batch (or cancel a single review). */
  onClose: () => void;
  /** Skip only the current entry and continue the batch. Defaults to onClose. */
  onSkip?: () => void;
  onExitToReview?: () => void;
  onCancelBatch?: () => void;
  queuedItemCount?: number;
  batchProgress?: { current: number; total: number; remaining?: number };
  onApplyConditionToRemaining?: (condition: ItemCondition) => void;
  batchLabel?: string;
  /**
   * Prevent accidental Escape / overlay dismiss (e.g. entry review with stubbed drafts).
   * When true, also disables overlay click-to-close.
   */
  dangerous?: boolean;
}

export function ProductReviewFlow({
  data,
  loading = false,
  loadingMessage = 'Looking up product…',
  onConfirm,
  onRefreshLookup,
  onClose,
  onSkip,
  onExitToReview,
  onCancelBatch,
  queuedItemCount = 0,
  batchProgress,
  onApplyConditionToRemaining,
  batchLabel,
  dangerous = false,
}: ProductReviewFlowProps) {
  const skipOrClose = onSkip ?? onClose;
  const [resolvedData, setResolvedData] = useState<ProductReviewData | null>(null);
  const [showDisambiguation, setShowDisambiguation] = useState(false);
  const toast = useToast();
  const lastReviewToastRef = useRef<string | null>(null);

  useEffect(() => {
    setResolvedData(null);
    setShowDisambiguation(false);
    lastReviewToastRef.current = null;
  }, [data?.searchQuery, data?.variant, data?.photoUrl, data?.originalUpc, data?.originalSku]);

  // Only clear local disambiguation state when a full loading spinner replaces the form
  // (no data yet). Refresh with existing data keeps the form mounted.
  useEffect(() => {
    if (!loading || data) return;
    setResolvedData(null);
    setShowDisambiguation(false);
    lastReviewToastRef.current = null;
  }, [loading, data]);

  const activeData = resolvedData ?? data;

  useEffect(() => {
    const message = activeData?.scanError || activeData?.lookupError;
    if (!message || message === lastReviewToastRef.current) return;
    lastReviewToastRef.current = message;
    toastReviewMessage(toast, message);
  }, [activeData?.scanError, activeData?.lookupError, toast]);

  const showExitToReview = queuedItemCount > 0 && onExitToReview;
  const showCancelBatch = Boolean(onCancelBatch);
  const showLoadingExit = showExitToReview || showCancelBatch;
  const batchItemLabel = data?.variant === 'photo' ? 'Photo' : 'Entry';
  const batchBanner = batchProgress && batchProgress.total > 1 ? (
    <BatchProgressBanner
      batchProgress={batchProgress}
      itemLabel={batchItemLabel}
      queuedItemCount={queuedItemCount}
      onExitToReview={onExitToReview}
      onCancelBatch={onCancelBatch}
    />
  ) : null;

  // Keep the review form mounted while refreshing an existing entry.
  if (loading && !activeData) {
    return (
      <>
        {batchBanner}
        <Modal
          compact
          hideHeader
          hideClose
          bareBody
          dangerous={dangerous}
          closeOnOverlayClick={false}
          overlayClassName="modal-overlay--entry-review"
          overlayRole="status"
          overlayAriaLive="polite"
          className="product-review-loading"
          onClose={onClose}
        >
          <div className="spinner" />
          <p>{loadingMessage}</p>
          {batchLabel && <p className="text-muted-sm">{batchLabel}</p>}
          {showLoadingExit && (
            <BatchExitActions
              className="product-review-exit-actions"
              queuedItemCount={queuedItemCount}
              onExitToReview={showExitToReview ? onExitToReview : undefined}
              onCancel={showCancelBatch ? onCancelBatch : undefined}
              exitLabel="Finish later →"
              cancelLabel={batchProgress ? 'Save remaining & close' : 'Cancel'}
              cancelVariant="ghost"
            />
          )}
          {!showLoadingExit && (
            <button type="button" className="btn-ghost btn-sm" onClick={onClose}>
              Cancel
            </button>
          )}
        </Modal>
      </>
    );
  }

  if (!activeData) return batchBanner;

  const disambiguationRequired = needsProductDisambiguation(activeData) || showDisambiguation;
  const ambiguousResults = activeData.ambiguousResults;

  if (disambiguationRequired && ambiguousResults?.length) {
    return (
      <>
        {batchBanner}
        <AmbiguousModal
          query={activeData.searchQuery}
          results={ambiguousResults}
          dangerous={dangerous}
          subtitle={
            activeData.ambiguousReason
              ? `${activeData.ambiguousReason} Pick the exact product from ${ambiguousResults.length} candidates.`
              : undefined
          }
          onSelect={(product: Product) => {
            setResolvedData(withSelectedProduct(activeData, product));
            setShowDisambiguation(false);
          }}
          onClose={() => {
            if (needsProductDisambiguation(activeData)) {
              // Closing while a match is required exits the batch (or cancels single).
              onClose();
              return;
            }
            setShowDisambiguation(false);
          }}
        />
      </>
    );
  }

  const matchedProduct = activeData.matchedProduct ?? activeData.suggestedProduct ?? null;

  return (
    <>
      {batchBanner}
      <ItemModalReview
        key={`${activeData.variant}-${activeData.searchQuery}-${matchedProduct?.title ?? 'manual'}`}
        data={activeData}
        matchedProduct={matchedProduct}
        allAmbiguousResults={ambiguousResults}
        dangerous={dangerous}
        onRequestDisambiguation={
          ambiguousResults?.length
            ? () => setShowDisambiguation(true)
            : undefined
        }
        onRefreshLookup={onRefreshLookup}
        refreshingLookup={Boolean(loading && activeData)}
        onConfirm={onConfirm}
        onClose={onClose}
        onSkip={batchProgress ? skipOrClose : undefined}
        onExitToReview={onExitToReview}
        queuedItemCount={queuedItemCount}
        batchProgress={batchProgress}
        onApplyConditionToRemaining={onApplyConditionToRemaining}
      />
    </>
  );
}
