'use client';

import { useEffect, useMemo, useState } from 'react';
import type {
  ItemCondition,
  MarketPricePreference,
  MarketplaceListing,
  MarketplacePlatform,
  Product,
  UserItemWithCatalog,
} from '@/types';
import { LOOKUP_STATUS, MARKETPLACE_LABELS, WORKFLOW_STATUS } from '@/types';
import type { ProductImageSelection } from '@/components/review/ProductImagePicker';
import { ItemModalShell } from '@/components/listings/ItemModalShell';
import { ProductMatchInsight } from '@/components/review/ProductMatchInsight';
import { AmbiguousModal } from '@/components/review/AmbiguousModal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { OriginalInputPanel } from './OriginalInputPanel';
import { TagPicker } from './TagPicker';
import { collectReviewImageCandidates } from '@/utils/review';
import { useUserSettings } from '@/contexts/UserSettingsContext';
import { useInventory } from '@/contexts/InventoryContext';
import { useToast } from '@/contexts/ToastContext';
import { resolveMarketPricePreference } from '@/utils/settings';
import { calculateDraftPrice, resolveItemMarketPrice } from '@/utils/pricing';
import {
  getMarketPriceOptionId,
  getMarketPriceOptions,
  optionDisplayLabel,
  resolveProductMarketSelection,
} from '@/utils/marketPrice';
import { formatPrice, resolveSearchParams, searchProduct } from '@/utils/search';
import {
  catalogToProduct,
  getDetectedTitle,
  getItemListingDescription,
  getItemSelectedImageUrls,
  getItemTitle,
  getItemUpc,
  hasConfirmedListingPrice,
  patchItemListingDescription,
} from '@/utils/items';
import { formatSchemaOrDbError } from '@/utils/schemaError';

export interface UserItemModalNavigation {
  index: number;
  total: number;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
}

interface UserItemModalProps {
  item: UserItemWithCatalog;
  onClose: () => void;
  onSave: (updates: Partial<UserItemWithCatalog>) => void;
  onSaveAsDraft?: (updates: Partial<UserItemWithCatalog>) => void;
  /** Called after an in-modal Amazon/UPC refresh updates the item. */
  onItemUpdated?: (item: UserItemWithCatalog) => void;
  saveAsDraftLabel?: string;
  onDelete?: () => void;
  readOnly?: boolean;
  /** Move Ready item back to Reviewed for editing. */
  onUnlockEdit?: () => void;
  /** Move a live listing back to Ready to export. */
  onReturnToReady?: () => void;
  navigation?: UserItemModalNavigation;
}

function findPendingGuidedListing(
  listings: UserItemWithCatalog['marketplaceListings'],
): { platform: MarketplacePlatform; listing: MarketplaceListing } | null {
  for (const platform of ['facebook', 'tcgplayer'] as const) {
    const listing = listings[platform];
    if (listing?.status === 'pending') {
      return { platform, listing };
    }
  }
  return null;
}

export function UserItemModal({
  item,
  onClose,
  onSave,
  onSaveAsDraft,
  onItemUpdated,
  saveAsDraftLabel,
  onDelete,
  readOnly = false,
  onUnlockEdit,
  onReturnToReady,
  navigation,
}: UserItemModalProps) {
  const { settings } = useUserSettings();
  const { applyReviewToItem, updateItem, clearLookupRetry } = useInventory();
  const toast = useToast();
  const product = useMemo(() => catalogToProduct(item.catalog, item), [item]);

  const [title, setTitle] = useState(getItemTitle(item));
  const [description, setDescription] = useState(getItemListingDescription(item));
  const [quantity, setQuantity] = useState(item.quantity);
  const [condition, setCondition] = useState<ItemCondition | null>(item.condition);
  const [pricingMode, setPricingMode] = useState(item.pricingMode);
  const [percentBelow, setPercentBelow] = useState(item.percentBelow);
  const [manualPrice, setManualPrice] = useState(item.price);
  const [marketPricePreference, setMarketPricePreference] = useState<MarketPricePreference>(
    resolveMarketPricePreference(settings),
  );
  const [selectedMarketPriceSource, setSelectedMarketPriceSource] = useState<
    string | undefined
  >(item.selectedMarketPriceSource ?? undefined);
  const [imageSelection, setImageSelection] = useState<ProductImageSelection>(() => ({
    selectedUrls: getItemSelectedImageUrls(item),
    userImageUrl: item.userImageUrl ?? undefined,
    preferredImageSource: item.preferredImageSource ?? 'catalog',
  }));
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState(item.query);
  const [lookupMessage, setLookupMessage] = useState<string | null>(null);
  /** Candidates from the last ambiguous refresh — kept so "Change" stays available. */
  const [ambiguousOptions, setAmbiguousOptions] = useState<Product[] | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  /** True when a refresh could not confirm the match, so what's shown may be wrong. */
  const [matchStale, setMatchStale] = useState(false);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  const [pendingNav, setPendingNav] = useState<'prev' | 'next' | null>(null);

  const isDirty = useMemo(() => {
    if (readOnly) return false;
    const initialTitle = getItemTitle(item);
    const initialDescription = getItemListingDescription(item);
    const initialImages = getItemSelectedImageUrls(item);
    return (
      title !== initialTitle ||
      description !== initialDescription ||
      quantity !== item.quantity ||
      condition !== item.condition ||
      pricingMode !== item.pricingMode ||
      percentBelow !== item.percentBelow ||
      manualPrice !== item.price ||
      (selectedMarketPriceSource ?? null) !== (item.selectedMarketPriceSource ?? null) ||
      JSON.stringify(imageSelection.selectedUrls) !== JSON.stringify(initialImages)
    );
  }, [
    readOnly,
    item,
    title,
    description,
    quantity,
    condition,
    pricingMode,
    percentBelow,
    manualPrice,
    selectedMarketPriceSource,
    imageSelection.selectedUrls,
  ]);

  const reviewData = useMemo(
    () => ({
      variant: item.source === 'photo' ? ('photo' as const) : ('entry' as const),
      searchQuery: item.query,
      originalUpc: item.originalUpc ?? undefined,
      originalSku: item.originalSku ?? undefined,
      photoUrl: item.photoUrl ?? undefined,
      readableLines: [],
      matchedProduct: product,
      ambiguousResults: null,
      initialQuantity: item.quantity,
      initialCondition: item.condition,
      initialPricingMode: item.pricingMode,
      initialPercentBelow: item.percentBelow,
      initialManualPrice: item.price,
      source: item.source,
    }),
    [item, product],
  );

  const imageCandidates = useMemo(
    () => collectReviewImageCandidates(reviewData, product, item.userImageUrl ?? undefined),
    [reviewData, product, item.userImageUrl],
  );

  const marketPrice = useMemo(
    () => resolveItemMarketPrice(item, marketPricePreference, selectedMarketPriceSource ?? null),
    [item, marketPricePreference, selectedMarketPriceSource],
  );

  const marketSourceLabel = useMemo(() => {
    if (!product) return undefined;
    const selection = resolveProductMarketSelection(
      product,
      marketPricePreference,
      selectedMarketPriceSource ?? null,
    );
    const option = getMarketPriceOptions(product).find(
      o => getMarketPriceOptionId(o) === selection.optionId,
    );
    return option ? optionDisplayLabel(option) : undefined;
  }, [product, marketPricePreference, selectedMarketPriceSource]);

  const finalPrice = useMemo(
    () =>
      calculateDraftPrice(marketPrice, {
        pricingMode,
        percentBelow,
        manualPrice,
      }),
    [marketPrice, pricingMode, percentBelow, manualPrice],
  );

  // Reset form when navigating to another item.
  useEffect(() => {
    setTitle(getItemTitle(item));
    setDescription(getItemListingDescription(item));
    setQuantity(item.quantity);
    setCondition(item.condition);
    setPricingMode(item.pricingMode);
    setPercentBelow(item.percentBelow);
    setManualPrice(item.price);
    setSelectedMarketPriceSource(item.selectedMarketPriceSource ?? undefined);
    setImageSelection({
      selectedUrls: getItemSelectedImageUrls(item),
      userImageUrl: item.userImageUrl ?? undefined,
      preferredImageSource: item.preferredImageSource ?? 'catalog',
    });
    setSearchQuery(item.query);
    setLookupMessage(null);
    setAmbiguousOptions(null);
    setPickerOpen(false);
    setMatchStale(false);
    setDiscardConfirmOpen(false);
    setPendingNav(null);
  }, [item.id]); // eslint-disable-line react-hooks/exhaustive-deps -- intentional reset on id change

  // Keep search field in sync when the saved query changes (e.g. after Look up
  // or a background retry). Do not depend on lookupStatus/catalog — those update
  // while typing and would wipe in-progress edits.
  useEffect(() => {
    if (refreshing) return;
    setSearchQuery(item.query);
  }, [item.query, refreshing]);

  useEffect(() => {
    if (!navigation) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (!navigation.hasPrev) return;
        if (isDirty) {
          setPendingNav('prev');
          setDiscardConfirmOpen(true);
          return;
        }
        navigation.onPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (!navigation.hasNext) return;
        if (isDirty) {
          setPendingNav('next');
          setDiscardConfirmOpen(true);
          return;
        }
        navigation.onNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigation, isDirty]);

  const pendingGuided = findPendingGuidedListing(item.marketplaceListings);
  // Allow marking guided listings live even when the rest of the modal is read-only.
  const listedToggle = pendingGuided
    ? {
        checked: false,
        onChange: (checked: boolean) => {
          if (!checked || !pendingGuided) return;
          const { platform, listing } = pendingGuided;
          const nextListings = {
            ...item.marketplaceListings,
            [platform]: {
              ...listing,
              status: 'active' as const,
              lastSyncedAt: new Date().toISOString(),
            },
          };
          updateItem(item.id, { marketplaceListings: nextListings });
          onItemUpdated?.({ ...item, marketplaceListings: nextListings });
          toast.success(`Marked live on ${MARKETPLACE_LABELS[platform]}.`);
        },
      }
    : undefined;

  const detectedTitle = getDetectedTitle(item);
  const itemUpc = getItemUpc(item);

  const requestClose = () => {
    if (isDirty) {
      setPendingNav(null);
      setDiscardConfirmOpen(true);
      return;
    }
    onClose();
  };

  const requestNavigate = (dir: 'prev' | 'next') => {
    if (!navigation) return;
    if (dir === 'prev' && !navigation.hasPrev) return;
    if (dir === 'next' && !navigation.hasNext) return;
    if (isDirty) {
      setPendingNav(dir);
      setDiscardConfirmOpen(true);
      return;
    }
    if (dir === 'prev') navigation.onPrev();
    else navigation.onNext();
  };

  /**
   * Re-price against a freshly matched product. Manual pricing is left alone —
   * the user typed that number deliberately — but market and %-below listings
   * are repriced so a refresh actually fixes a bad price.
   */
  const repricedFor = (nextProduct: Product): number | null => {
    if (pricingMode === 'manual') return null;
    const selection = resolveProductMarketSelection(
      nextProduct,
      marketPricePreference,
      selectedMarketPriceSource ?? null,
    );
    return calculateDraftPrice(selection.price, { pricingMode, percentBelow, manualPrice });
  };

  const applyMatchedProduct = async (nextProduct: Product) => {
    const previousPrice = item.price;
    const nextPrice = repricedFor(nextProduct);
    const trimmedQuery = searchQuery.trim() || item.query;

    const next = await applyReviewToItem(item.id, {
      query: trimmedQuery,
      product: nextProduct,
      lookupStatus: LOOKUP_STATUS.Found,
      ...(nextPrice != null ? { price: nextPrice } : {}),
    });

    const previousDetected = getDetectedTitle(item);
    if (!title.trim() || title.trim() === previousDetected) {
      setTitle(getItemTitle(next));
    }

    const previousDescription = getItemListingDescription(item);
    if (!description.trim() || description.trim() === previousDescription) {
      setDescription(getItemListingDescription(next));
    }

    setImageSelection(prev => {
      if (prev.selectedUrls.length > 0) return prev;
      return {
        selectedUrls: getItemSelectedImageUrls(next),
        userImageUrl: next.userImageUrl ?? undefined,
        preferredImageSource: next.preferredImageSource ?? 'catalog',
      };
    });

    setLookupMessage(null);
    setMatchStale(false);
    setAmbiguousOptions(null);
    setPickerOpen(false);
    onItemUpdated?.(next);

    if (nextPrice != null && nextPrice !== previousPrice) {
      toast.success(
        `Match updated — price ${formatPrice(previousPrice)} → ${formatPrice(nextPrice)}`,
      );
    } else if (pricingMode === 'manual') {
      toast.success('Match updated. Your manual price was kept.');
    } else {
      toast.success('Match refreshed — price unchanged.');
    }
  };

  const handleRefreshLookup = async () => {
    if (readOnly || refreshing) return;

    const trimmedQuery = searchQuery.trim();
    if (!trimmedQuery) {
      toast.info('Enter a search term to look up.');
      return;
    }

    setRefreshing(true);
    setLookupMessage(null);

    try {
      // Claim the lookup so SearchProcessor won't start (or will skip overwrite),
      // and persist a better query for later retries.
      clearLookupRetry(item.id);
      updateItem(item.id, {
        query: trimmedQuery,
        lookupStatus: LOOKUP_STATUS.Searching,
      });

      const { query, upc, sku } = resolveSearchParams(trimmedQuery, {
        originalUpc: item.originalUpc ?? undefined,
        originalSku: item.originalSku ?? undefined,
      });
      const result = await searchProduct(query, upc, sku, { forceRefresh: true });

      if (result.type === 'found') {
        await applyMatchedProduct(result.product);
        return;
      }

      if (result.type === 'ambiguous') {
        // Drop the stale catalog so the UI stops showing a match we couldn't confirm.
        const next = await applyReviewToItem(item.id, {
          query: trimmedQuery,
          lookupStatus: LOOKUP_STATUS.Ambiguous,
          clearCatalog: true,
        });
        setAmbiguousOptions(result.results);
        setPickerOpen(true);
        setMatchStale(true);
        setLookupMessage(
          result.reason
            ? `${result.reason} Pick from ${result.results.length} candidates.`
            : `Found ${result.results.length} possible matches — pick the right one.`,
        );
        onItemUpdated?.(next);
        return;
      }

      if (result.type === 'not_found') {
        const next = await applyReviewToItem(item.id, {
          query: trimmedQuery,
          lookupStatus: LOOKUP_STATUS.NotFound,
          clearCatalog: true,
        });
        const message = 'No online match found. You can still edit details manually.';
        setMatchStale(true);
        setLookupMessage(message);
        onItemUpdated?.(next);
        toast.info(message);
        return;
      }

      const reason = result.reason || 'Product lookup is unavailable.';
      setLookupMessage(reason);
      toast.error(reason);
      updateItem(item.id, { lookupStatus: LOOKUP_STATUS.Unavailable });
    } catch (err) {
      const message = formatSchemaOrDbError(err, 'Lookup failed.');
      setLookupMessage(message);
      toast.error(message);
      updateItem(item.id, { lookupStatus: LOOKUP_STATUS.Unavailable });
    } finally {
      setRefreshing(false);
    }
  };

  const handleSelectAmbiguous = async (selected: Product) => {
    setPickerOpen(false);
    setRefreshing(true);
    try {
      await applyMatchedProduct(selected);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not apply that match.');
    } finally {
      setRefreshing(false);
    }
  };

  const saveBlockedReason = !title.trim()
    ? 'Add a listing title'
    : !condition
      ? 'Choose a condition'
      : undefined;

  const buildUpdates = (): Partial<UserItemWithCatalog> => {
    const selectedUrls = imageSelection.selectedUrls;
    return {
      customTitle: title.trim() !== detectedTitle ? title.trim() : null,
      ...patchItemListingDescription(description),
      quantity,
      condition,
      pricingMode,
      percentBelow,
      price: finalPrice ?? manualPrice,
      imageUrl: selectedUrls[0] ?? null,
      imageUrls: selectedUrls,
      userImageUrl: imageSelection.userImageUrl ?? null,
      preferredImageSource: imageSelection.preferredImageSource,
      selectedMarketPriceSource: selectedMarketPriceSource ?? null,
    };
  };

  const handleSave = () => {
    if (saveBlockedReason) {
      toast.info(saveBlockedReason);
      return;
    }
    onSave(buildUpdates());
    onClose();
  };

  const handleSaveAsDraft = () => {
    if (!onSaveAsDraft) return;
    onSaveAsDraft(buildUpdates());
  };

  const matchUncertain = !product || matchStale || Boolean(ambiguousOptions?.length);
  const lookupPending =
    item.lookupStatus === LOOKUP_STATUS.Idle || item.lookupStatus === LOOKUP_STATUS.Searching;
  const pendingMessage =
    lookupPending && !product && !lookupMessage
      ? item.lookupStatus === LOOKUP_STATUS.Searching || refreshing
        ? 'Looking up in the background… You can edit the search and look up now to jump ahead.'
        : 'Queued for online lookup… You can edit the search and look up now.'
      : undefined;
  const matchStatusLabel = matchStale
    ? 'Unconfirmed'
    : product
      ? 'Matched'
      : lookupPending
        ? 'Looking up'
        : 'No match';
  const primaryLabel =
    item.workflowStatus === WORKFLOW_STATUS.Draft && hasConfirmedListingPrice(finalPrice)
      ? 'Save & mark Reviewed'
      : 'Save changes';

  return (
    <>
    <ItemModalShell
      overlayClassName="modal-overlay--entry-review"
      modalClassName="photo-review-modal item-edit-modal"
      layout="split"
      title="Edit item"
      subtitle={
        readOnly
          ? onReturnToReady
            ? 'Live listing. Move it back to Ready to export to export or list again.'
            : onUnlockEdit
              ? 'Queued for export. Edit to move back to Reviewed.'
              : 'This listing is locked.'
          : 'Update listing details, match, and price.'
      }
      batchProgress={
        navigation && navigation.total > 1
          ? { current: navigation.index + 1, total: navigation.total }
          : undefined
      }
      batchLabel="Item"
      headerExtra={
        <div className="item-edit-header-extra">
          {navigation && navigation.total > 1 && (
            <div className="item-nav-arrows" role="group" aria-label="Browse items">
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => requestNavigate('prev')}
                disabled={!navigation.hasPrev}
                aria-label="Previous item"
              >
                ←
              </button>
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => requestNavigate('next')}
                disabled={!navigation.hasNext}
                aria-label="Next item"
              >
                →
              </button>
            </div>
          )}
          {readOnly && onReturnToReady ? (
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={onReturnToReady}
            >
              Move back to Ready to export
            </button>
          ) : null}
          {readOnly && onUnlockEdit ? (
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={onUnlockEdit}
            >
              Edit (move to Reviewed)
            </button>
          ) : null}
        </div>
      }
      onClose={requestClose}
      readOnly={readOnly}
      beforeBody={
        readOnly && onReturnToReady ? (
          <div className="item-ready-banner" role="status">
            Live listing — move it back to Ready to export to export or list again.
          </div>
        ) : readOnly && onUnlockEdit ? (
          <div className="item-ready-banner" role="status">
            Queued for export — Edit to change
          </div>
        ) : undefined
      }
      imageMissingBanner={
        imageSelection.selectedUrls.length === 0 ? (
          <div className="product-image-missing-banner">
            No image selected — click images below or upload your own.
          </div>
        ) : undefined
      }
      imageCandidates={imageCandidates}
      imageSelection={imageSelection}
      onImageChange={setImageSelection}
      imageAlt={title || 'Product'}
      beforeForm={
        <OriginalInputPanel
          item={item}
          defaultOpen={matchUncertain}
          warning={
            matchUncertain
              ? lookupMessage ??
                (matchStale
                  ? 'The last refresh could not confirm this match — compare against your input.'
                  : !product
                    ? 'No online match — compare against your input before saving.'
                    : 'Multiple matches available — compare against your input before saving.')
              : undefined
          }
        />
      }
      afterForm={<TagPicker userItemId={item.id} readOnly={readOnly} />}
      titleValue={title}
      onTitleChange={setTitle}
      titlePlaceholder={detectedTitle || 'Product title…'}
      titleRequired
      titleHint={
        detectedTitle && title !== detectedTitle ? (
          <span className="text-muted-sm">Detected: {detectedTitle}</span>
        ) : undefined
      }
      descriptionValue={description}
      onDescriptionChange={setDescription}
      descriptionPlaceholder="Product description…"
      condition={condition}
      quantity={quantity}
      onConditionChange={setCondition}
      onQuantityChange={setQuantity}
      matchInsight={
        <ProductMatchInsight
          product={product}
          marketPrice={marketPrice}
          marketSourceLabel={marketSourceLabel}
          upc={itemUpc}
          emptyMessage={lookupMessage ?? undefined}
          pendingMessage={pendingMessage}
          staleWarning={
            matchStale && product
              ? lookupMessage ??
                'The last refresh could not confirm this match — the details below may be wrong.'
              : undefined
          }
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          onRefresh={readOnly ? undefined : () => void handleRefreshLookup()}
          onPickDifferent={
            !readOnly && ambiguousOptions?.length ? () => setPickerOpen(true) : undefined
          }
          refreshing={refreshing}
          searchReadOnly={readOnly}
        />
      }
      product={product}
      marketPricePreference={marketPricePreference}
      selectedMarketPriceSource={selectedMarketPriceSource}
      onMarketPricePreferenceChange={setMarketPricePreference}
      onSelectedMarketPriceSourceChange={setSelectedMarketPriceSource}
      marketPrice={marketPrice}
      pricingMode={pricingMode}
      percentBelow={percentBelow}
      manualPrice={manualPrice}
      finalPrice={finalPrice}
      onPricingModeChange={setPricingMode}
      onPercentBelowChange={setPercentBelow}
      onManualPriceChange={setManualPrice}
      matchStatusLabel={matchStatusLabel}
      listedToggle={
        listedToggle
          ? {
              checked: listedToggle.checked,
              onChange: listedToggle.onChange,
            }
          : undefined
      }
      onDelete={readOnly ? undefined : onDelete}
      footerBefore={
        !readOnly && onSaveAsDraft ? (
          <button type="button" className="btn-link" onClick={handleSaveAsDraft}>
            {saveAsDraftLabel ?? 'Save as draft'}
          </button>
        ) : undefined
      }
      secondaryLabel={readOnly ? 'Close' : 'Cancel'}
      onSecondary={requestClose}
      primaryLabel={readOnly ? undefined : primaryLabel}
      onPrimary={readOnly ? undefined : handleSave}
      primaryDisabledReason={readOnly ? undefined : saveBlockedReason}
    />

    {pickerOpen && ambiguousOptions?.length ? (
      <AmbiguousModal
        query={item.query}
        results={ambiguousOptions}
        subtitle={`${lookupMessage ? `${lookupMessage} ` : ''}Choosing one updates this listing's details and price.`}
        overlayClassName="modal-overlay--stacked"
        onSelect={product => void handleSelectAmbiguous(product)}
        onClose={() => setPickerOpen(false)}
      />
    ) : null}

    {discardConfirmOpen && (
      <ConfirmDialog
        title="Discard changes?"
        message={
          pendingNav
            ? 'You have unsaved edits. Discard them and switch items?'
            : 'You have unsaved edits on this item. Close without saving?'
        }
        confirmLabel="Discard"
        danger
        onConfirm={() => {
          setDiscardConfirmOpen(false);
          const dir = pendingNav;
          setPendingNav(null);
          if (dir === 'prev') navigation?.onPrev();
          else if (dir === 'next') navigation?.onNext();
          else onClose();
        }}
        onCancel={() => {
          setPendingNav(null);
          setDiscardConfirmOpen(false);
        }}
      />
    )}
    </>
  );
}
