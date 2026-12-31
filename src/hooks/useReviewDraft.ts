'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  EbayCondition,
  MarketPricePreference,
  PricingMode,
  Product,
} from '@/types';
import { useUserSettings } from '@/contexts/UserSettingsContext';
import type { ProductImageSelection } from '@/components/review/ProductImagePicker';
import {
  buildInitialDescription,
  collectReviewImageCandidates,
  type ProductReviewConfirmPayload,
  type ProductReviewData,
} from '@/utils/review';
import {
  composeFromAssignments,
  suggestInitialLineAssignments,
  type OcrLineAssignment,
  type OcrLineTarget,
} from '@/utils/ocr';
import { calculateDraftPrice } from '@/utils/pricing';
import {
  resolveInitialSelectedSource,
  resolveProductMarketPrice,
  resolveProductMarketSelection,
} from '@/utils/marketPrice';
import {
  resolveDefaultPricing,
  resolveMarketPricePreference,
  resolveTitleTemplate,
} from '@/utils/settings';
import { formatListingTitle } from '@/utils/titleTemplate';
import type { TextCaseFormat } from '@/utils/textCase';
import {
  applyReviewDefaultOffers,
  collectReviewDefaultOffers,
} from '@/utils/reviewDefaults';

interface UseReviewDraftOptions {
  data: ProductReviewData;
  matchedProduct: Product | null;
  onConfirm: (
    payload: ProductReviewConfirmPayload,
    leaveAsDraft?: boolean,
  ) => void | Promise<void>;
}

export function useReviewDraft({ data, matchedProduct, onConfirm }: UseReviewDraftOptions) {
  const { settings, applyDefaultTitleCase, applyDefaultDescriptionCase, updateSettings } =
    useUserSettings();

  const isPhoto = data.variant === 'photo';
  const activeProduct = matchedProduct ?? data.suggestedProduct ?? null;
  const pricingDefaults = resolveDefaultPricing(settings, {
    manualPrice: data.initialManualPrice,
    pricingMode: data.initialPricingMode,
    percentBelow: data.initialPercentBelow,
  });

  const detectedTitle =
    data.parseResult?.fullTitle ??
    data.searchQuery ??
    activeProduct?.title ??
    '';

  const initialAssignments = useMemo(
    () => suggestInitialLineAssignments(data.readableLines, data.parseResult ?? null),
    [data.readableLines, data.parseResult],
  );
  const initialComposed = useMemo(
    () => composeFromAssignments(initialAssignments),
    [initialAssignments],
  );

  const defaultTitle = isPhoto
    ? (initialComposed.title || activeProduct?.title || data.searchQuery || detectedTitle)
    : (activeProduct?.title ?? initialComposed.title ?? data.searchQuery ?? detectedTitle);

  const defaultDescription = isPhoto
    ? (initialComposed.description || activeProduct?.description || buildInitialDescription(data.originalUpc, data.originalSku, data.importNotes))
    : (activeProduct?.description ?? initialComposed.description ?? buildInitialDescription(data.originalUpc, data.originalSku, data.importNotes) ?? '');

  const titleTemplate = resolveTitleTemplate(settings);

  /** Case transform first, then the template, so its literal text is untouched. */
  const buildTemplatedTitle = (rawTitle: string): string =>
    formatListingTitle(titleTemplate, {
      matchedTitle: applyDefaultTitleCase(rawTitle),
      setName: data.parseResult?.setName,
      productType: data.parseResult?.packType,
      brand: activeProduct?.brand,
    });

  const templatedDefaultTitle = buildTemplatedTitle(defaultTitle);

  const reviewItemKey = `${data.variant}|${data.searchQuery}|${data.photoUrl ?? ''}|${data.originalUpc ?? ''}|${data.originalSku ?? ''}`;

  const [lineAssignments, setLineAssignments] = useState<OcrLineAssignment[]>(initialAssignments);
  const [title, setTitle] = useState(templatedDefaultTitle);
  const [description, setDescription] = useState(() =>
    applyDefaultDescriptionCase(defaultDescription),
  );
  const [titleEditedManually, setTitleEditedManually] = useState(false);
  const [descriptionEditedManually, setDescriptionEditedManually] = useState(false);
  const [quantity, setQuantity] = useState(data.initialQuantity);
  const [condition, setCondition] = useState<EbayCondition | null>(data.initialCondition);
  const [pricingMode, setPricingMode] = useState<PricingMode>(pricingDefaults.pricingMode);
  const [percentBelow, setPercentBelow] = useState(pricingDefaults.percentBelow);
  const [manualPrice, setManualPrice] = useState(pricingDefaults.manualPrice);
  const resolvedMarketPricePreference = resolveMarketPricePreference(settings);
  const [marketPricePreference, setMarketPricePreference] = useState<MarketPricePreference>(
    resolvedMarketPricePreference,
  );
  const [selectedMarketPriceSource, setSelectedMarketPriceSource] = useState<
    string | undefined
  >(() => resolveInitialSelectedSource(activeProduct, resolvedMarketPricePreference));
  const [titleCaseUsed, setTitleCaseUsed] = useState<TextCaseFormat | null>(null);
  const [descriptionCaseUsed, setDescriptionCaseUsed] = useState<TextCaseFormat | null>(null);
  const [pendingConfirmPayload, setPendingConfirmPayload] = useState<ProductReviewConfirmPayload | null>(null);
  const [pendingDefaultOffers, setPendingDefaultOffers] = useState<
    ReturnType<typeof collectReviewDefaultOffers>
  >([]);
  const [saving, setSaving] = useState(false);
  const initialPricingRef = useRef(pricingDefaults);
  const leaveAsDraftRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => () => { mountedRef.current = false; }, []);

  const initialImageCandidates = useMemo(
    () => collectReviewImageCandidates(data, activeProduct),
    [data, activeProduct],
  );
  const initialSelectedUrl =
    data.variant === 'photo' && data.photoUrl
      ? data.photoUrl
      : activeProduct?.imageUrls[0] ?? initialImageCandidates[0]?.url ?? null;

  const [imageSelection, setImageSelection] = useState<ProductImageSelection>(() => ({
    selectedUrls: initialSelectedUrl ? [initialSelectedUrl] : [],
    userImageUrl: undefined,
    preferredImageSource:
      data.variant === 'photo' && data.photoUrl ? 'user' : 'catalog',
  }));
  const imageSelectionEditedRef = useRef(false);
  const imageSelectionReviewKeyRef = useRef(reviewItemKey);

  useEffect(() => {
    setLineAssignments(initialAssignments);
    setTitleEditedManually(false);
    setDescriptionEditedManually(false);
    setTitle(templatedDefaultTitle);
    setDescription(applyDefaultDescriptionCase(defaultDescription));
    setPricingMode(pricingDefaults.pricingMode);
    setPercentBelow(pricingDefaults.percentBelow);
    setManualPrice(pricingDefaults.manualPrice);
    initialPricingRef.current = pricingDefaults;
    if (imageSelectionReviewKeyRef.current !== reviewItemKey) {
      imageSelectionReviewKeyRef.current = reviewItemKey;
      imageSelectionEditedRef.current = false;
      setImageSelection({
        selectedUrls: initialSelectedUrl ? [initialSelectedUrl] : [],
        userImageUrl: undefined,
        preferredImageSource:
          data.variant === 'photo' && data.photoUrl ? 'user' : 'catalog',
      });
    } else if (!imageSelectionEditedRef.current && initialSelectedUrl) {
      // A lookup refresh can replace its candidates or return none. Keep the
      // current selection in that case; only seed a selection if it is empty.
      setImageSelection(current => current.selectedUrls.length > 0 ? current : {
        selectedUrls: [initialSelectedUrl],
        userImageUrl: current.userImageUrl,
        preferredImageSource:
          data.variant === 'photo' && data.photoUrl ? 'user' : 'catalog',
      });
    }
  }, [
    reviewItemKey,
    initialAssignments,
    templatedDefaultTitle,
    defaultDescription,
    pricingDefaults,
    applyDefaultTitleCase,
    applyDefaultDescriptionCase,
    initialSelectedUrl,
    data.variant,
    data.photoUrl,
  ]);

  useEffect(() => {
    setCondition(data.initialCondition);
    setQuantity(data.initialQuantity);
  }, [reviewItemKey, data.initialCondition, data.initialQuantity]);

  useEffect(() => {
    const preference = resolveMarketPricePreference(settings);
    setMarketPricePreference(preference);
    setSelectedMarketPriceSource(resolveInitialSelectedSource(activeProduct, preference));
  }, [reviewItemKey, activeProduct, settings]);

  useEffect(() => {
    if (titleEditedManually) return;
    if (templatedDefaultTitle.trim()) {
      setTitle(templatedDefaultTitle);
    }
  }, [templatedDefaultTitle, titleEditedManually]);

  /** "Reapply template" — discards manual edits and rebuilds from the match. */
  const reapplyTitleTemplate = () => {
    const next = buildTemplatedTitle(defaultTitle);
    if (!next.trim()) return;
    setTitle(next);
    setTitleEditedManually(false);
  };

  const imageCandidates = useMemo(
    () => collectReviewImageCandidates(data, activeProduct, imageSelection.userImageUrl),
    [data, activeProduct, imageSelection.userImageUrl],
  );

  const updateImageSelection = (selection: ProductImageSelection) => {
    imageSelectionEditedRef.current = true;
    setImageSelection(selection);
  };

  const market = activeProduct
    ? resolveProductMarketPrice(activeProduct, marketPricePreference, selectedMarketPriceSource)
    : null;
  const yourPrice = calculateDraftPrice(market, {
    pricingMode,
    percentBelow,
    manualPrice,
  });

  const applyAssignments = (
    assignments: OcrLineAssignment[],
    options: { fromLinePicker?: boolean } = {},
  ) => {
    setLineAssignments(assignments);
    const composed = composeFromAssignments(assignments);
    const syncFromLines = options.fromLinePicker || !titleEditedManually;
    const syncDescFromLines = options.fromLinePicker || !descriptionEditedManually;
    if (syncFromLines) {
      setTitle(applyDefaultTitleCase(composed.title));
    }
    if (syncDescFromLines) {
      setDescription(applyDefaultDescriptionCase(composed.description));
    }
  };

  const setLineTarget = (line: string, target: OcrLineTarget) => {
    setTitleEditedManually(false);
    setDescriptionEditedManually(false);
    applyAssignments(
      lineAssignments.map(a => (a.line === line ? { line, target } : a)),
      { fromLinePicker: true },
    );
  };

  const moveLine = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= lineAssignments.length) return;
    const next = [...lineAssignments];
    [next[index], next[nextIndex]] = [next[nextIndex]!, next[index]!];
    setTitleEditedManually(false);
    setDescriptionEditedManually(false);
    applyAssignments(next, { fromLinePicker: true });
  };

  const resetLabelAssignments = () => {
    setTitleEditedManually(false);
    setDescriptionEditedManually(false);
    applyAssignments(initialAssignments, { fromLinePicker: true });
    if (data.parseResult?.fullTitle) {
      setTitle(applyDefaultTitleCase(data.parseResult.fullTitle));
    }
  };

  const buildConfirmPayload = (): ProductReviewConfirmPayload | null => {
    const trimmedTitle = title.trim() || data.searchQuery.trim() || detectedTitle.trim();
    if (!trimmedTitle) return null;

    const trimmedDescription = description.trim();
    const selectedImageUrls = imageSelection.selectedUrls;
    const selectedImageUrl = selectedImageUrls[0] ?? null;
    const imageUrls = selectedImageUrls.length
      ? [
          ...selectedImageUrls,
          ...(activeProduct?.imageUrls.filter(url => !selectedImageUrls.includes(url)) ?? []),
        ]
      : activeProduct?.imageUrls ?? [];

    const priceSelection = activeProduct
      ? resolveProductMarketSelection(activeProduct, marketPricePreference, selectedMarketPriceSource)
      : { price: null, source: null, optionId: null };

    const product = activeProduct
      ? {
          ...activeProduct,
          title: detectedTitle || activeProduct.title,
          description: trimmedDescription || activeProduct.description,
          imageUrls,
          marketPrice: priceSelection.price ?? activeProduct.marketPrice,
          marketPriceSource: priceSelection.source ?? activeProduct.marketPriceSource,
        }
      : trimmedDescription || selectedImageUrls.length
        ? {
            title: trimmedTitle,
            description: trimmedDescription,
            imageUrls: selectedImageUrls,
          }
        : undefined;

    return {
      query: trimmedTitle,
      source: data.source,
      customTitle: trimmedTitle || null,
      customDescription: trimmedDescription || null,
      originalUpc: data.originalUpc ?? null,
      originalSku: data.originalSku ?? null,
      quantity,
      condition,
      pricingMode,
      percentBelow,
      price: manualPrice,
      pricingSource: 'amazon',
      selectedMarketPriceSource: selectedMarketPriceSource ?? priceSelection.optionId ?? null,
      category: null,
      notes: '',
      product,
      photoUrl: data.photoUrl ?? null,
      userImageUrl: imageSelection.userImageUrl ?? null,
      preferredImageSource: imageSelection.preferredImageSource,
      selectedImageUrl: selectedImageUrl ?? undefined,
      selectedImageUrls,
      parseMeta: data.parseResult
        ? {
            packType: data.parseResult.packType ?? undefined,
            cardCount: data.parseResult.cardCount ?? undefined,
          }
        : undefined,
    };
  };

  /** The `*` markers are real: title and condition must be set before saving. */
  const confirmBlockedReason = !title.trim()
    ? 'Add a listing title to continue'
    : !condition
      ? 'Choose a condition to continue'
      : null;

  /** Runs onConfirm with an in-flight flag so the footer can block double-submits. */
  const runConfirm = async (payload: ProductReviewConfirmPayload, leaveAsDraft: boolean) => {
    if (saving) return;
    setSaving(true);
    try {
      await onConfirm(payload, leaveAsDraft);
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  };

  const handleConfirm = (leaveAsDraft = false) => {
    if (saving || confirmBlockedReason) return;
    const payload = buildConfirmPayload();
    if (!payload) return;

    leaveAsDraftRef.current = leaveAsDraft;

    const offers = collectReviewDefaultOffers(
      settings,
      {
        titleCase: titleCaseUsed ?? undefined,
        descriptionCase: descriptionCaseUsed ?? undefined,
        pricingMode,
        percentBelow,
      },
      initialPricingRef.current,
    );

    if (offers.length) {
      setPendingConfirmPayload(payload);
      setPendingDefaultOffers(offers);
      return;
    }

    void runConfirm(payload, leaveAsDraft);
  };

  const finishConfirm = (payload: ProductReviewConfirmPayload) => {
    setPendingConfirmPayload(null);
    setPendingDefaultOffers([]);
    void runConfirm(payload, leaveAsDraftRef.current);
  };

  const handleSaveDefaultsConfirm = () => {
    if (pendingConfirmPayload) {
      const patch = applyReviewDefaultOffers(
        {
          titleCase: titleCaseUsed ?? undefined,
          descriptionCase: descriptionCaseUsed ?? undefined,
          pricingMode,
          percentBelow,
        },
        pendingDefaultOffers,
      );
      updateSettings(patch);
      finishConfirm(pendingConfirmPayload);
    }
  };

  const handleSaveDefaultsDecline = () => {
    if (pendingConfirmPayload) {
      finishConfirm(pendingConfirmPayload);
    }
  };

  return {
    isPhoto,
    activeProduct,
    detectedTitle,
    initialAssignments,
    lineAssignments,
    title,
    setTitle,
    setTitleEditedManually,
    reapplyTitleTemplate,
    /** True when the current title already matches the template output. */
    titleMatchesTemplate: title.trim() === templatedDefaultTitle.trim(),
    description,
    setDescription,
    setDescriptionEditedManually,
    quantity,
    setQuantity,
    condition,
    setCondition,
    pricingMode,
    setPricingMode,
    percentBelow,
    setPercentBelow,
    manualPrice,
    setManualPrice,
    marketPricePreference,
    setMarketPricePreference,
    selectedMarketPriceSource,
    setSelectedMarketPriceSource,
    titleCaseUsed,
    setTitleCaseUsed,
    descriptionCaseUsed,
    setDescriptionCaseUsed,
    imageSelection,
    setImageSelection: updateImageSelection,
    imageCandidates,
    market,
    yourPrice,
    setLineTarget,
    moveLine,
    resetLabelAssignments,
    handleConfirm,
    handleConfirmAsDraft: () => handleConfirm(true),
    saving,
    confirmBlockedReason,
    pendingDefaultOffers,
    handleSaveDefaultsConfirm,
    handleSaveDefaultsDecline,
  };
}
