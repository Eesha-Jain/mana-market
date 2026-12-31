'use client';

import { forwardRef, useImperativeHandle, useState, useRef, type ChangeEvent } from 'react';
import { useInventoryActions } from '@/contexts/InventoryContext';
import { useToast } from '@/contexts/ToastContext';
import { useUserSettings } from '@/contexts/UserSettingsContext';
import { buildPhotoReviewData, lookupProductForReview, resolveConfirmedPricing } from '@/utils/review';
import { persistPhotoScanImage } from '@/utils/images';
import { ProductReviewFlow } from '@/components/review/ProductReviewFlow';
import { PhotoCaptureTargetSelector } from './PhotoCaptureTargetSelector';
import { PhotoCaptureActions } from './PhotoCaptureActions';
import type { ProductReviewConfirmPayload, ProductReviewData } from '@/utils/review';
import { lookupStatusFromMatch } from '@/utils/items';
import {
  describePhotoCaptureTarget,
  type PhotoCaptureTarget,
} from '@/utils/settings';

export interface PhotoScanTabHandle {
  hasPendingWork: () => boolean;
}

interface PendingPhoto {
  id: string;
  file: File;
  previewUrl: string;
}

const IMAGE_EXT = /\.(jpe?g|png|gif|webp|heic|heif|bmp|tiff?|avif)$/i;

function newPhotoId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `photo-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function isImageFile(file: File): boolean {
  if (!file.type) return true;
  if (file.type.startsWith('image/')) return true;
  return IMAGE_EXT.test(file.name);
}

function addPendingFiles(files: FileList | File[], existing: PendingPhoto[]): PendingPhoto[] {
  const seen = new Set(existing.map(p => `${p.file.name}-${p.file.size}-${p.file.lastModified}`));
  const added: PendingPhoto[] = [];

  for (const file of files) {
    if (!isImageFile(file)) continue;
    const key = `${file.name}-${file.size}-${file.lastModified}`;
    if (seen.has(key)) continue;
    seen.add(key);
    added.push({
      id: newPhotoId(),
      file,
      previewUrl: URL.createObjectURL(file),
    });
  }

  return [...existing, ...added];
}

function revokePendingPhotos(photos: PendingPhoto[]) {
  for (const photo of photos) {
    URL.revokeObjectURL(photo.previewUrl);
  }
}

/** Label text read off the photo — the closest equivalent to typed input. */
function originalInputFromScan(data: ProductReviewData | null): string | null {
  if (!data) return null;
  return data.ocrText?.trim() || data.readableLines.join('\n').trim() || null;
}

export const PhotoScanTab = forwardRef<PhotoScanTabHandle>(function PhotoScanTab(_props, ref) {
  const { addItem } = useInventoryActions();
  const toast = useToast();
  const {
    photoCaptureTarget,
    isSettingConfigured,
    updateSettings,
  } = useUserSettings();
  const singleFileRef = useRef<HTMLInputElement>(null);
  const singleCameraRef = useRef<HTMLInputElement>(null);
  const bulkFileRef = useRef<HTMLInputElement>(null);
  const bulkCameraRef = useRef<HTMLInputElement>(null);

  const [scanMode, setScanMode] = useState<'single' | 'bulk'>('single');
  const [sessionCaptureTarget, setSessionCaptureTarget] = useState<PhotoCaptureTarget | null>(null);

  const photoTargetConfigured = isSettingConfigured('photoCaptureTarget');
  const effectiveCaptureTarget = sessionCaptureTarget ?? photoCaptureTarget;
  const requirePhotoTargetSelection = !photoTargetConfigured && !sessionCaptureTarget;

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [reviewData, setReviewData] = useState<ProductReviewData | null>(null);

  const [pendingPhotos, setPendingPhotos] = useState<PendingPhoto[]>([]);
  const [bulkProcessing, setBulkProcessing] = useState(false);
  const [bulkIndex, setBulkIndex] = useState(0);

  const pendingPhotosRef = useRef(pendingPhotos);
  const bulkIndexRef = useRef(bulkIndex);
  const bulkProcessingRef = useRef(bulkProcessing);
  const scanningRef = useRef(scanning);
  const reviewDataRef = useRef(reviewData);
  const previewUrlRef = useRef(previewUrl);
  const activeBulkQueueRef = useRef<PendingPhoto[]>([]);
  const bulkRunIdRef = useRef(0);
  const singleRunIdRef = useRef(0);
  const currentPhotoFileRef = useRef<File | null>(null);
  pendingPhotosRef.current = pendingPhotos;
  bulkIndexRef.current = bulkIndex;
  bulkProcessingRef.current = bulkProcessing;
  scanningRef.current = scanning;
  reviewDataRef.current = reviewData;
  previewUrlRef.current = previewUrl;

  useImperativeHandle(ref, () => ({
    hasPendingWork: () =>
      bulkProcessingRef.current ||
      scanningRef.current ||
      !!reviewDataRef.current ||
      pendingPhotosRef.current.length > 0 ||
      !!previewUrlRef.current,
  }));

  const resetSingle = () => {
    singleRunIdRef.current += 1;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setReviewData(null);
    setScanning(false);
  };

  const resetBulk = () => {
    bulkRunIdRef.current += 1;
    revokePendingPhotos(pendingPhotos);
    revokePendingPhotos(activeBulkQueueRef.current);
    activeBulkQueueRef.current = [];
    bulkProcessingRef.current = false;
    setPendingPhotos([]);
    setBulkProcessing(false);
    setBulkIndex(0);
    setReviewData(null);
    setScanning(false);
  };

  const resetAll = () => {
    resetSingle();
    resetBulk();
  };

  const handleCaptureTargetChange = (target: PhotoCaptureTarget) => {
    setSessionCaptureTarget(target);
    if (!photoTargetConfigured) {
      updateSettings({ photoCaptureTarget: target });
      toast.success(`Saved default: ${describePhotoCaptureTarget(target)}`);
    }
  };

  const ensureCaptureTarget = (): PhotoCaptureTarget | null => {
    if (effectiveCaptureTarget) return effectiveCaptureTarget;
    toast.error('Choose what you are photographing before taking a photo.');
    return null;
  };

  const captureHint =
    effectiveCaptureTarget === 'upc'
      ? 'Point at the UPC barcode — the black lines with numbers underneath.'
      : effectiveCaptureTarget === 'label'
        ? 'Point at the product label on the front — we will read the text for you to review.'
        : 'Choose what you are photographing above, then take a photo.';

  const queueItem = async (payload: ProductReviewConfirmPayload, leaveAsDraft = false) => {
    let photoUrl = payload.photoUrl;
    let userImageUrl = payload.userImageUrl;
    let preferredImageSource = payload.preferredImageSource;

    try {
      const persisted = await persistPhotoScanImage(photoUrl ?? undefined, currentPhotoFileRef.current ?? undefined);
      if (persisted.photoUrl) photoUrl = persisted.photoUrl;
      if (persisted.userImageUrl) userImageUrl = persisted.userImageUrl;
      if (persisted.preferredImageSource) preferredImageSource = persisted.preferredImageSource;
    } catch {
      // Local blob kept for in-app preview when upload is unavailable.
    }

    const { price, workflowStatus } = resolveConfirmedPricing(payload, leaveAsDraft);

    await addItem(payload.query, 'photo', {
      photoUrl,
      originalInput: originalInputFromScan(reviewData),
      userImageUrl: userImageUrl ?? null,
      preferredImageSource: preferredImageSource ?? null,
      quantity: payload.quantity,
      condition: payload.condition,
      pricingMode: payload.pricingMode,
      percentBelow: payload.percentBelow,
      price,
      workflowStatus,
      pricingSource: payload.pricingSource ?? 'amazon',
      selectedMarketPriceSource: payload.selectedMarketPriceSource,
      customTitle: payload.customTitle ?? null,
      customDescription: payload.customDescription ?? null,
      imageUrl: payload.selectedImageUrls?.[0] ?? payload.selectedImageUrl ?? null,
      imageUrls:
        payload.selectedImageUrls ??
        (payload.selectedImageUrl ? [payload.selectedImageUrl] : []),
      lookupStatus: lookupStatusFromMatch(!!payload.product),
      product: payload.product,
    });
  };

  const processSingleImage = async (file: File) => {
    const captureTarget = ensureCaptureTarget();
    if (!captureTarget) return;

    resetSingle();
    const runId = ++singleRunIdRef.current;
    setScanning(true);

    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    currentPhotoFileRef.current = file;

    try {
      const data = await buildPhotoReviewData(file, objectUrl, { captureTarget });
      if (runId !== singleRunIdRef.current) return;
      setReviewData(data);
    } finally {
      if (runId === singleRunIdRef.current) {
        setScanning(false);
      }
    }
  };

  const finishBulkQueue = () => {
    const photos = activeBulkQueueRef.current;
    bulkRunIdRef.current += 1;
    revokePendingPhotos(photos);
    activeBulkQueueRef.current = [];
    bulkProcessingRef.current = false;
    setPendingPhotos([]);
    setBulkProcessing(false);
    setBulkIndex(0);
    setReviewData(null);
    setScanning(false);
  };

  const processBulkPhotoAt = async (index: number, photos: PendingPhoto[]) => {
    if (index >= photos.length) {
      finishBulkQueue();
      return;
    }

    const captureTarget = ensureCaptureTarget();
    if (!captureTarget) {
      finishBulkQueue();
      return;
    }

    const runId = ++bulkRunIdRef.current;

    setBulkIndex(index);
    setReviewData(null);
    setScanning(true);

    const photo = photos[index]!;
    currentPhotoFileRef.current = photo.file;
    try {
      const data = await buildPhotoReviewData(photo.file, photo.previewUrl, { captureTarget });
      if (runId !== bulkRunIdRef.current) return;
      setReviewData(data);
    } catch (err) {
      if (runId !== bulkRunIdRef.current) return;
      const message = err instanceof Error ? err.message : 'Photo scan failed.';
      setReviewData({
        variant: 'photo',
        searchQuery: '',
        photoUrl: photo.previewUrl,
        readableLines: [],
        matchedProduct: null,
        suggestedProduct: null,
        ambiguousResults: null,
        scanError: message,
        initialQuantity: 1,
        initialCondition: null,
        initialPricingMode: 'market',
        initialPercentBelow: 10,
        initialManualPrice: 0,
        source: 'photo',
      });
    } finally {
      if (runId === bulkRunIdRef.current) {
        setScanning(false);
      }
    }
  };

  const startBulkReview = (photos = pendingPhotosRef.current) => {
    if (!photos.length || bulkProcessingRef.current) return;
    if (!ensureCaptureTarget()) return;

    activeBulkQueueRef.current = photos;
    bulkProcessingRef.current = true;
    setBulkProcessing(true);
    setBulkIndex(0);
    void processBulkPhotoAt(0, photos);
  };

  const advanceBulk = () => {
    void processBulkPhotoAt(bulkIndexRef.current + 1, activeBulkQueueRef.current);
  };

  const handleConfirmReview = async (
    payload: ProductReviewConfirmPayload,
    leaveAsDraft = false,
  ) => {
    try {
      await queueItem(payload, leaveAsDraft);
    } catch (err) {
      // Stay on this photo so the user can retry instead of losing the scan.
      toast.error(err instanceof Error ? err.message : 'Could not save this item.');
      return;
    }

    if (bulkProcessingRef.current) {
      setReviewData(null);
      advanceBulk();
      return;
    }

    resetSingle();
  };

  const handleCloseReview = () => {
    if (bulkProcessingRef.current) {
      setReviewData(null);
      advanceBulk();
      return;
    }

    resetSingle();
  };

  const refreshCurrentPhotoLookup = (queryOverride?: string) => {
    if (scanning) return;

    const trimmed = queryOverride?.trim();
    const existing = reviewData;
    if (trimmed && existing) {
      const runId = bulkProcessingRef.current
        ? ++bulkRunIdRef.current
        : ++singleRunIdRef.current;
      setScanning(true);
      void (async () => {
        try {
          const lookup = await lookupProductForReview(trimmed, {
            originalUpc: existing.originalUpc,
            originalSku: existing.originalSku,
            forceRefresh: true,
          });
          const stillCurrent = bulkProcessingRef.current
            ? runId === bulkRunIdRef.current
            : runId === singleRunIdRef.current;
          if (!stillCurrent) return;
          setReviewData({
            ...existing,
            searchQuery: trimmed,
            matchedProduct: lookup.matchedProduct,
            suggestedProduct: lookup.matchedProduct,
            ambiguousResults: lookup.ambiguousResults,
            ambiguousReason: lookup.ambiguousReason,
            imageCandidates: lookup.imageCandidates ?? existing.imageCandidates,
            missingImage: lookup.missingImage,
            lookupError: lookup.lookupError,
            scanError: undefined,
          });
        } catch (err) {
          const stillCurrent = bulkProcessingRef.current
            ? runId === bulkRunIdRef.current
            : runId === singleRunIdRef.current;
          if (!stillCurrent) return;
          toast.error(err instanceof Error ? err.message : 'Lookup failed.');
        } finally {
          const stillCurrent = bulkProcessingRef.current
            ? runId === bulkRunIdRef.current
            : runId === singleRunIdRef.current;
          if (stillCurrent) setScanning(false);
        }
      })();
      return;
    }

    const captureTarget = ensureCaptureTarget();
    if (!captureTarget) return;

    if (bulkProcessingRef.current) {
      const photo = activeBulkQueueRef.current[bulkIndexRef.current];
      if (!photo) return;

      const runId = ++bulkRunIdRef.current;
      currentPhotoFileRef.current = photo.file;
      setScanning(true);
      void (async () => {
        try {
          const data = await buildPhotoReviewData(photo.file, photo.previewUrl, {
            captureTarget,
            forceRefresh: true,
          });
          if (runId !== bulkRunIdRef.current) return;
          setReviewData(data);
        } catch (err) {
          if (runId !== bulkRunIdRef.current) return;
          const message = err instanceof Error ? err.message : 'Photo scan failed.';
          setReviewData({
            variant: 'photo',
            searchQuery: '',
            photoUrl: photo.previewUrl,
            readableLines: [],
            matchedProduct: null,
            suggestedProduct: null,
            ambiguousResults: null,
            scanError: message,
            initialQuantity: 1,
            initialCondition: null,
            initialPricingMode: 'market',
            initialPercentBelow: 10,
            initialManualPrice: 0,
            source: 'photo',
          });
        } finally {
          if (runId === bulkRunIdRef.current) {
            setScanning(false);
          }
        }
      })();
      return;
    }

    const file = currentPhotoFileRef.current;
    const url = previewUrl;
    if (!file || !url) return;

    const runId = ++singleRunIdRef.current;
    setScanning(true);
    void (async () => {
      try {
        const data = await buildPhotoReviewData(file, url, {
          captureTarget,
          forceRefresh: true,
        });
        if (runId !== singleRunIdRef.current) return;
        setReviewData(data);
      } catch (err) {
        if (runId !== singleRunIdRef.current) return;
        toast.error(err instanceof Error ? err.message : 'Photo scan failed.');
      } finally {
        if (runId === singleRunIdRef.current) {
          setScanning(false);
        }
      }
    })();
  };

  const handleCancelBatch = () => {
    if (bulkProcessingRef.current) {
      finishBulkQueue();
      return;
    }

    resetSingle();
  };

  const handleSingleFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = Array.from(e.currentTarget.files ?? [])[0];
    e.currentTarget.value = '';
    if (file && isImageFile(file)) processSingleImage(file);
  };

  const handleBulkFiles = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.currentTarget.files ?? []);
    e.currentTarget.value = '';
    if (!picked.length) return;

    const next = addPendingFiles(picked, pendingPhotosRef.current);

    if (next.length === pendingPhotosRef.current.length) {
      toast.error('No image files were recognized. Try JPG, PNG, or HEIC.');
      return;
    }

    setPendingPhotos(next);
  };

  const removePendingPhoto = (id: string) => {
    setPendingPhotos(prev => {
      const target = prev.find(p => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter(p => p.id !== id);
    });
  };

  const switchMode = (mode: 'single' | 'bulk') => {
    if (bulkProcessingRef.current || scanning || reviewData) return;
    resetAll();
    setScanMode(mode);
  };

  const queuePhotos = bulkProcessing ? activeBulkQueueRef.current : pendingPhotos;
  const bulkProgress = bulkProcessing && queuePhotos.length > 0
    ? {
        current: bulkIndex + 1,
        total: queuePhotos.length,
        remaining: queuePhotos.length - bulkIndex - 1,
      }
    : undefined;

  const showBulkCollecting = scanMode === 'bulk' && !bulkProcessing;
  const showBulkProcessing = scanMode === 'bulk' && bulkProcessing && !reviewData;
  const currentBulkPhoto = queuePhotos[bulkIndex];

  const openCamera = (ref: React.RefObject<HTMLInputElement | null>) => {
    if (!ensureCaptureTarget()) return;
    ref.current?.click();
  };

  const photoBatchLabel = bulkProgress
    ? `Photo ${bulkProgress.current} of ${bulkProgress.total}`
    : undefined;

  const scanningMessage =
    effectiveCaptureTarget === 'upc' ? 'Reading barcode…' : 'Reading label…';

  return (
    <div className="tab-content">
      <p className="tab-hint">
        Photograph product packaging to look up listings. UPC barcodes are the most reliable;
        front-label photos work too — Gemini reads the text for you to review.
      </p>

      <PhotoCaptureTargetSelector
        value={effectiveCaptureTarget}
        onChange={handleCaptureTargetChange}
        requireSelection={requirePhotoTargetSelection}
      />

      <div className="photo-scan-mode-bar">
        <button
          type="button"
          className={`photo-scan-mode-btn${scanMode === 'single' ? ' active' : ''}`}
          onClick={() => switchMode('single')}
          disabled={bulkProcessing}
        >
          📷 Single
        </button>
        <button
          type="button"
          className={`photo-scan-mode-btn${scanMode === 'bulk' ? ' active' : ''}`}
          onClick={() => switchMode('bulk')}
          disabled={bulkProcessing}
        >
          🖼️ Bulk
        </button>
      </div>

      {scanMode === 'bulk' && (
        <>
          <input
            ref={bulkFileRef}
            type="file"
            accept="image/*,.jpg,.jpeg,.png,.webp,.heic,.heif"
            multiple
            className="sr-only"
            data-testid="bulk-library-input"
            onChange={handleBulkFiles}
          />
          <input
            ref={bulkCameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={handleBulkFiles}
          />
        </>
      )}

      {scanMode === 'single' && (
        <div className="photo-scan-area">
          {!previewUrl ? (
            <PhotoCaptureActions
              onTakePhoto={() => openCamera(singleCameraRef)}
              onChooseLibrary={() => {
                if (!ensureCaptureTarget()) return;
                singleFileRef.current?.click();
              }}
              hint={captureHint}
            />
          ) : (
            <div className="photo-scan-preview">
              <img src={previewUrl} alt="Product preview" className="photo-scan-image" />
              {scanning && (
                <div className="photo-scan-overlay">
                  <div className="spinner" />
                  <span>{scanningMessage}</span>
                  <button type="button" className="btn-ghost btn-sm photo-bulk-scan-cancel" onClick={handleCancelBatch}>
                    Cancel
                  </button>
                </div>
              )}
              {!scanning && !reviewData && (
                <button className="btn-ghost btn-sm photo-scan-retake" onClick={resetSingle}>
                  ↩ Retake / Choose different photo
                </button>
              )}
            </div>
          )}
          {!previewUrl && (
            <>
              <input ref={singleFileRef} type="file" accept="image/*" className="sr-only" onChange={handleSingleFile} />
              <input ref={singleCameraRef} type="file" accept="image/*" capture="environment" className="sr-only" onChange={handleSingleFile} />
            </>
          )}
        </div>
      )}

      {showBulkCollecting && (
        <div className="photo-bulk-collect">
          <PhotoCaptureActions
            onTakePhoto={() => openCamera(bulkCameraRef)}
            onChooseLibrary={() => {
              if (!ensureCaptureTarget()) return;
              bulkFileRef.current?.click();
            }}
            libraryLabel="Add from library"
          />

          {pendingPhotos.length > 0 ? (
            <>
              <div className="photo-bulk-grid">
                {pendingPhotos.map((photo, i) => (
                  <div key={photo.id} className="photo-bulk-thumb-wrap">
                    <img src={photo.previewUrl} alt={`Photo ${i + 1}`} className="photo-bulk-thumb" />
                    <span className="photo-bulk-thumb-index">{i + 1}</span>
                    <button
                      type="button"
                      className="photo-bulk-thumb-remove"
                      onClick={() => removePendingPhoto(photo.id)}
                      aria-label={`Remove photo ${i + 1}`}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
              <div className="photo-bulk-actions">
                <button type="button" className="btn-ghost photo-bulk-clear" onClick={resetBulk}>
                  Clear all
                </button>
                <button type="button" className="btn-primary photo-bulk-done" onClick={() => startBulkReview()}>
                  Done — review {pendingPhotos.length} photo{pendingPhotos.length !== 1 ? 's' : ''}
                </button>
              </div>
            </>
          ) : (
            <p className="text-muted-sm photo-bulk-empty">
              Add photos with the camera or pick several from your library, then click Done to review each one.
            </p>
          )}
        </div>
      )}

      {showBulkProcessing && (
        <div className="photo-bulk-processing">
          <div className="photo-scan-preview">
            {currentBulkPhoto && (
              <img
                src={currentBulkPhoto.previewUrl}
                alt={`Photo ${(bulkProgress?.current ?? bulkIndex + 1)}`}
                className="photo-scan-image"
              />
            )}
            <div className="photo-scan-overlay">
              <div className="spinner" />
              <span>
                {scanningMessage.replace('…', '')} photo {bulkProgress?.current ?? bulkIndex + 1}
                {bulkProgress ? ` of ${bulkProgress.total}` : ''}…
              </span>
              <button type="button" className="btn-ghost btn-sm photo-bulk-scan-cancel" onClick={handleCancelBatch}>
                Cancel upload
              </button>
            </div>
          </div>
        </div>
      )}

      {reviewData && (
        <ProductReviewFlow
          key={bulkProcessing ? `${bulkIndex}-${reviewData.photoUrl}` : reviewData.photoUrl}
          data={reviewData}
          loading={scanning}
          loadingMessage="Looking up product…"
          onConfirm={handleConfirmReview}
          onRefreshLookup={refreshCurrentPhotoLookup}
          onClose={bulkProcessing ? handleCancelBatch : handleCloseReview}
          onSkip={bulkProcessing ? handleCloseReview : undefined}
          onExitToReview={bulkProcessing ? handleCancelBatch : undefined}
          queuedItemCount={bulkProcessing ? Math.max(0, (bulkProgress?.remaining ?? 0) + 1) : 0}
          batchProgress={bulkProgress}
          batchLabel={photoBatchLabel}
        />
      )}
    </div>
  );
});
