'use client';

import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { ImageCandidate, ImageCandidateSource, PreferredImageSource } from '@/types';
import { useToast } from '@/contexts/ToastContext';
import { uploadProductImage } from '@/utils/imageUpload';

const SOURCE_LABELS: Record<ImageCandidateSource, string> = {
  amazon_catalog: 'Amazon catalog',
  upc_catalog: 'UPC catalog',
  ebay_catalog: 'eBay listing',
  user_upload: 'Your upload',
  user_photo: 'Your photo',
};

export interface ProductImageSelection {
  /** Ordered selected listing images; first is the cover / primary. */
  selectedUrls: string[];
  userImageUrl?: string;
  preferredImageSource: PreferredImageSource;
}

interface ProductImagePickerProps {
  candidates: ImageCandidate[];
  selection: ProductImageSelection;
  onChange: (selection: ProductImageSelection) => void;
  alt?: string;
  emptyMessage?: string;
  readOnly?: boolean;
  variant?: 'default' | 'alternatives' | 'selected';
}

function dedupeCandidates(candidates: ImageCandidate[]): ImageCandidate[] {
  const seen = new Set<string>();
  return candidates.filter(candidate => {
    if (!candidate.url || seen.has(candidate.url)) return false;
    seen.add(candidate.url);
    return true;
  });
}

function dedupeUrls(urls: string[]): string[] {
  const seen = new Set<string>();
  return urls.filter(url => {
    if (!url || seen.has(url)) return false;
    seen.add(url);
    return true;
  });
}

export function buildImageCandidatesFromProduct(
  imageUrls: string[] = [],
  imageCandidates?: ImageCandidate[],
  photoUrl?: string,
  userImageUrl?: string,
): ImageCandidate[] {
  const merged: ImageCandidate[] = [...(imageCandidates ?? [])];

  for (const url of imageUrls) {
    if (!merged.some(candidate => candidate.url === url)) {
      merged.push({ url, source: 'amazon_catalog' });
    }
  }

  if (userImageUrl && !merged.some(candidate => candidate.url === userImageUrl)) {
    merged.unshift({ url: userImageUrl, source: 'user_upload' });
  }

  if (photoUrl && !merged.some(candidate => candidate.url === photoUrl)) {
    merged.unshift({ url: photoUrl, source: 'user_photo' });
  }

  return dedupeCandidates(merged);
}

export function getImageSourceLabel(source: ImageCandidateSource): string {
  return SOURCE_LABELS[source];
}

export function getPrimaryImageUrl(selection: ProductImageSelection): string | null {
  return selection.selectedUrls[0] ?? null;
}

function preferredSourceForUrls(
  urls: string[],
  candidates: ImageCandidate[],
  userImageUrl?: string,
): PreferredImageSource {
  const primary = urls[0];
  if (!primary) return userImageUrl ? 'user' : 'catalog';
  const match = candidates.find(c => c.url === primary);
  if (match?.source === 'user_upload' || match?.source === 'user_photo') return 'user';
  if (userImageUrl && primary === userImageUrl) return 'user';
  return 'catalog';
}

export function ProductImagePicker({
  candidates,
  selection,
  onChange,
  alt = 'Product',
  emptyMessage = 'No image found online — upload your own',
  readOnly = false,
  variant = 'default',
}: ProductImagePickerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const [uploading, setUploading] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);

  const allCandidates = dedupeCandidates(candidates);
  const selectedUrls = dedupeUrls(selection.selectedUrls);
  const selectedIndex = new Map(selectedUrls.map((url, index) => [url, index]));
  const selectedCount = selectedUrls.length;
  const heroUrl = selectedCount > 0 ? selectedUrls[Math.min(slideIndex, selectedCount - 1)] : null;

  if (variant === 'selected') {
    return (
      <section className="product-image-picker product-image-picker--selected" aria-label="Selected listing images">
        <div className="product-image-picker-grid">
          {selectedUrls.map((url, index) => (
            <div className="product-image-picker-thumb product-image-picker-thumb--active" key={url}>
              <button type="button" className="product-image-picker-thumb-preview" onClick={() => setSlideIndex(index)} aria-label={`Selected listing image ${index + 1}`}>
                <img src={url} alt="" />
                <span className="product-image-picker-thumb-order" aria-hidden="true">{index + 1}</span>
              </button>
              {!readOnly && <button type="button" className="product-image-picker-thumb-remove" onClick={() => toggleCandidate(url, url === selection.userImageUrl)} aria-label={`Remove image ${index + 1}`}>×</button>}
            </div>
          ))}
          {selectedUrls.length === 0 && <span className="product-image-picker-selection-empty">No images selected</span>}
        </div>
      </section>
    );
  }

  useEffect(() => {
    if (selectedCount === 0) {
      setSlideIndex(0);
      return;
    }
    setSlideIndex(current => Math.min(current, selectedCount - 1));
  }, [selectedCount]);

  const emitSelection = (urls: string[], userImageUrl = selection.userImageUrl) => {
    const nextUrls = dedupeUrls(urls);
    onChange({
      selectedUrls: nextUrls,
      userImageUrl,
      preferredImageSource: preferredSourceForUrls(nextUrls, allCandidates, userImageUrl),
    });
  };

  const toggleCandidate = (url: string, isUser: boolean) => {
    const index = selectedIndex.get(url);
    if (index != null) {
      const nextUrls = selectedUrls.filter(u => u !== url);
      emitSelection(nextUrls);
      if (nextUrls.length === 0) {
        setSlideIndex(0);
      } else if (selectedUrls[slideIndex] === url) {
        setSlideIndex(Math.min(slideIndex, nextUrls.length - 1));
      } else if (index < slideIndex) {
        setSlideIndex(slideIndex - 1);
      }
      return;
    }

    const nextUserImageUrl = isUser ? url : selection.userImageUrl;
    const nextUrls = [...selectedUrls, url];
    emitSelection(nextUrls, nextUserImageUrl);
    setSlideIndex(nextUrls.length - 1);
  };

  /** Click toggles selection; if already selected, also show as hero preview. */
  const handleThumbClick = (url: string, isUser: boolean) => {
    const index = selectedIndex.get(url);
    if (index != null) {
      setSlideIndex(index);
      return;
    }
    toggleCandidate(url, isUser);
  };

  const handleThumbKeyToggle = (url: string, isUser: boolean) => {
    toggleCandidate(url, isUser);
  };

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;

    const invalid = files.find(file => !file.type.startsWith('image/'));
    if (invalid) {
      toast.error('Please choose image files only.');
      return;
    }

    setUploading(true);
    try {
      const uploaded: string[] = [];
      for (const file of files) {
        uploaded.push(await uploadProductImage(file));
      }
      const lastUpload = uploaded[uploaded.length - 1];
      const nextUrls = [...selectedUrls, ...uploaded];
      emitSelection(nextUrls, lastUpload ?? selection.userImageUrl);
      setSlideIndex(nextUrls.length - 1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const goPrev = () => {
    if (selectedCount < 2) return;
    setSlideIndex(current => (current - 1 + selectedCount) % selectedCount);
  };

  const goNext = () => {
    if (selectedCount < 2) return;
    setSlideIndex(current => (current + 1) % selectedCount);
  };

  if (variant === 'alternatives') {
    const alternativeCandidates = allCandidates.filter(candidate => !selectedIndex.has(candidate.url));
    return (
      <section className="product-image-picker product-image-picker--alternatives" aria-label="Alternative images">
        {alternativeCandidates.length > 0 ? (
          <div className="product-image-picker-grid">
            {alternativeCandidates.map(candidate => {
              const isUser = candidate.source === 'user_upload' || candidate.source === 'user_photo';
              return (
                <div key={candidate.url} className="product-image-picker-thumb">
                  <button type="button" className="product-image-picker-thumb-preview" onClick={() => handleThumbClick(candidate.url, isUser)} aria-label={`Add image from ${getImageSourceLabel(candidate.source)}`}>
                    <img src={candidate.url} alt="" />
                  </button>
                </div>
              );
            })}
          </div>
        ) : <p className="product-image-picker-selection-empty">No alternative images found.</p>}
        {!readOnly && (
          <div className="product-image-picker-actions">
            <input ref={fileInputRef} type="file" accept="image/*" multiple hidden onChange={handleUpload} />
            <button type="button" className="btn-secondary btn-sm" disabled={uploading} onClick={() => fileInputRef.current?.click()}>
              {uploading ? 'Uploading…' : 'Upload Images'}
            </button>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="product-image-picker" aria-label="Listing images">
      {heroUrl ? (
        <div className="product-image-picker-hero">
          <div className="product-image-picker-hero-stage">
            {selectedCount > 1 && (
              <button
                type="button"
                className="product-image-picker-nav product-image-picker-nav--prev"
                onClick={goPrev}
                aria-label="Previous selected image"
              >
                ‹
              </button>
            )}
            <img src={heroUrl} alt={alt} className="photo-review-hero-image" />
            {selectedCount > 1 && (
              <button
                type="button"
                className="product-image-picker-nav product-image-picker-nav--next"
                onClick={goNext}
                aria-label="Next selected image"
              >
                ›
              </button>
            )}
          </div>
          <span className="product-image-picker-hero-count">
            {selectedCount > 1
              ? `${slideIndex + 1} / ${selectedCount} · first selected is cover`
              : '1 image selected · cover'}
          </span>
        </div>
      ) : allCandidates.length > 0 ? (
        <div className="product-image-picker-empty">
          <p>Click images below to build your listing slideshow.</p>
        </div>
      ) : (
        <div className="product-image-picker-empty">
          <span className="product-image-picker-empty-icon" aria-hidden="true">📷</span>
          <p>{emptyMessage}</p>
        </div>
      )}

      {allCandidates.length > 0 && !readOnly && (
        <div className="product-image-picker-candidates">
          <span className="product-image-picker-label">Choose images</span>
          <p className="product-image-picker-hint">
            Click to add. First selected is the cover. Click a selected image to preview — use
            Remove to drop it.
          </p>
          <div className="product-image-picker-grid">
            {allCandidates.map(candidate => {
              const order = selectedIndex.get(candidate.url);
              const isSelected = order != null;
              const isViewing = isSelected && selectedUrls[slideIndex] === candidate.url;
              const isUser = candidate.source === 'user_upload' || candidate.source === 'user_photo';
              return (
                <div
                  key={candidate.url}
                  className={[
                    'product-image-picker-thumb',
                    isSelected ? 'product-image-picker-thumb--active' : '',
                    isViewing ? 'product-image-picker-thumb--viewing' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <button
                    type="button"
                    className="product-image-picker-thumb-preview"
                    onClick={() => handleThumbClick(candidate.url, isUser)}
                    aria-pressed={isSelected}
                    title={
                      isSelected
                        ? `Preview image ${order + 1} (cover order)`
                        : `Add image from ${getImageSourceLabel(candidate.source)}`
                    }
                    aria-label={
                      isSelected
                        ? `Selected image ${order + 1} — click to preview`
                        : `Add image from ${getImageSourceLabel(candidate.source)}`
                    }
                  >
                    <img src={candidate.url} alt="" />
                    {isSelected && (
                      <span className="product-image-picker-thumb-order" aria-hidden="true">
                        {order + 1}
                      </span>
                    )}
                    <span className="product-image-picker-thumb-badge">
                      {getImageSourceLabel(candidate.source)}
                    </span>
                  </button>
                  {isSelected && (
                    <button
                      type="button"
                      className="product-image-picker-thumb-remove"
                      onClick={() => handleThumbKeyToggle(candidate.url, isUser)}
                      aria-label={`Remove image ${order + 1} from selection`}
                      title="Remove from slideshow"
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {!readOnly && (
        <div className="product-image-picker-actions">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={handleUpload}
          />
          <button
            type="button"
            className="btn-secondary btn-sm"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploading ? 'Uploading…' : selectedCount > 0 ? 'Upload more images' : 'Upload your own'}
          </button>
        </div>
      )}
    </section>
  );
}
