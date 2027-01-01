'use client';

import { useEffect, type ReactNode } from 'react';
import type {
  EbayCondition,
  ImageCandidate,
  PricingMode,
  Product,
  MarketPricePreference,
} from '@/types';
import { Modal } from '@/components/ui/Modal';
import { LabeledFieldWithCase } from '@/components/ui/CaseFormatToolbar';
import {
  ProductImagePicker,
  type ProductImageSelection,
} from '@/components/review/ProductImagePicker';
import type { TextCaseFormat } from '@/utils/textCase';
import { formatPrice } from '@/utils/productApi';
import { Trash2 } from 'lucide-react';
import { ConditionQuantityFields } from './ConditionQuantityFields';
import { ListingPricingFields } from './ListingPricingFields';

export interface BatchProgress {
  current: number;
  total: number;
  remaining?: number;
}

export interface ItemModalShellProps {
  overlayClassName?: string;
  modalClassName?: string;
  layout?: 'stacked' | 'split';
  compactEditor?: boolean;
  imageVariant?: 'default' | 'alternatives' | 'selected';
  showPriceSummary?: boolean;
  hideSectionHeadings?: boolean;
  showPricingFields?: boolean;

  title: ReactNode;
  subtitle?: ReactNode;
  /** Extra content beside the modal title (e.g. nav arrows). */
  headerExtra?: ReactNode;
  batchProgress?: BatchProgress;
  batchLabel?: string;
  onClose: () => void;
  /** Block Escape / overlay dismiss when closing would discard stubbed drafts. */
  dangerous?: boolean;

  imageMissingBanner?: ReactNode;
  imageActions?: ReactNode;
  titleActions?: ReactNode;
  descriptionActions?: ReactNode;
  imageCandidates: ImageCandidate[];
  imageSelection: ProductImageSelection;
  onImageChange: (selection: ProductImageSelection) => void;
  imageAlt: string;

  beforeBody?: ReactNode;
  mediaAside?: ReactNode;
  beforeForm?: ReactNode;
  afterForm?: ReactNode;
  compactAfterForm?: ReactNode;

  formSectionTitle?: string;
  readOnly?: boolean;

  titleValue: string;
  onTitleChange: (value: string) => void;
  titlePlaceholder?: string;
  titleRequired?: boolean;
  titleHint?: ReactNode;
  onTitleFormatted?: () => void;
  onTitleFormatSelect?: (format: TextCaseFormat) => void;

  descriptionValue: string;
  onDescriptionChange: (value: string) => void;
  descriptionPlaceholder?: string;
  descriptionHint?: ReactNode;
  onDescriptionFormatted?: () => void;
  onDescriptionFormatSelect?: (format: TextCaseFormat) => void;

  conditionQuantitySection?: ReactNode;

  condition?: EbayCondition | null;
  quantity?: number;
  onConditionChange?: (condition: EbayCondition | null) => void;
  onQuantityChange?: (quantity: number) => void;
  onApplyConditionToRemaining?: (condition: EbayCondition) => void;

  matchInsight?: ReactNode;

  product: Product | null | undefined;
  marketPricePreference: MarketPricePreference;
  selectedMarketPriceSource?: string;
  onMarketPricePreferenceChange: (preference: MarketPricePreference) => void;
  onSelectedMarketPriceSourceChange: (source: string | undefined) => void;

  marketPrice: number | null;
  pricingMode: PricingMode;
  percentBelow: number;
  manualPrice: number;
  finalPrice: number | null;
  onPricingModeChange: (mode: PricingMode) => void;
  onPercentBelowChange: (value: number) => void;
  onManualPriceChange: (value: number) => void;

  /** Optional override for match status in the header chip (defaults from product). */
  matchStatusLabel?: string;

  listedToggle?: {
    checked: boolean;
    onChange: (checked: boolean) => void;
  };

  onDelete?: () => void;
  deleteLabel?: string;

  footerBefore?: ReactNode;
  footerMiddle?: ReactNode;
  footerAfter?: ReactNode;
  secondaryLabel: string;
  onSecondary: () => void;
  primaryLabel?: string;
  onPrimary?: () => void;
  /** Save in flight — disables the footer so the item cannot be saved twice. */
  primaryBusy?: boolean;
  primaryBusyLabel?: string;
  /** Blocks the primary action; the reason is shown next to the button. */
  primaryDisabledReason?: string;
  afterModal?: ReactNode;
}

export function ItemModalShell({
  overlayClassName = '',
  modalClassName = '',
  layout = 'split',
  compactEditor = false,
  imageVariant = 'default',
  showPriceSummary = true,
  hideSectionHeadings = false,
  showPricingFields = true,
  title,
  subtitle,
  headerExtra,
  batchProgress,
  batchLabel = 'Entry',
  onClose,
  dangerous = false,
  imageMissingBanner,
  imageActions,
  titleActions,
  descriptionActions,
  imageCandidates,
  imageSelection,
  onImageChange,
  imageAlt,
  beforeBody,
  mediaAside,
  beforeForm,
  afterForm,
  compactAfterForm,
  formSectionTitle = 'Listing',
  readOnly = false,
  titleValue,
  onTitleChange,
  titlePlaceholder,
  titleRequired,
  titleHint,
  onTitleFormatted,
  onTitleFormatSelect,
  descriptionValue,
  onDescriptionChange,
  descriptionPlaceholder,
  descriptionHint,
  onDescriptionFormatted,
  onDescriptionFormatSelect,
  conditionQuantitySection,
  condition = null,
  quantity = 1,
  onConditionChange,
  onQuantityChange,
  onApplyConditionToRemaining,
  matchInsight,
  product,
  selectedMarketPriceSource,
  onMarketPricePreferenceChange,
  onSelectedMarketPriceSourceChange,
  marketPrice,
  pricingMode,
  percentBelow,
  manualPrice,
  finalPrice,
  onPricingModeChange,
  onPercentBelowChange,
  onManualPriceChange,
  matchStatusLabel,
  listedToggle,
  onDelete,
  deleteLabel = 'Remove',
  footerBefore,
  footerMiddle,
  footerAfter,
  secondaryLabel,
  onSecondary,
  primaryLabel,
  onPrimary,
  primaryBusy = false,
  primaryBusyLabel = 'Saving…',
  primaryDisabledReason,
  afterModal,
}: ItemModalShellProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key !== 'Enter') return;
      if (primaryBusy || primaryDisabledReason || !onPrimary) return;
      event.preventDefault();
      onPrimary();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onPrimary, primaryBusy, primaryDisabledReason]);

  const resolvedMatchStatus =
    matchStatusLabel ?? (product ? 'Matched' : 'No match');

  const priceSummary = (
    <div className="item-price-summary" aria-label="Price summary">
      <span className="item-price-summary-item">
        <span className="item-price-summary-label">Your price</span>
        <span className="item-price-summary-value">
          {finalPrice != null && finalPrice > 0 ? formatPrice(finalPrice) : '—'}
        </span>
      </span>
      <span className="item-price-summary-item">
        <span className="item-price-summary-label">Market</span>
        <span className="item-price-summary-value">
          {marketPrice != null && marketPrice > 0 ? formatPrice(marketPrice) : '—'}
        </span>
      </span>
      <span className="item-price-summary-item">
        <span className="item-price-summary-label">Match</span>
        <span className="item-price-summary-value">{resolvedMatchStatus}</span>
      </span>
    </div>
  );

  const listedStrip = listedToggle ? (
    <label className="listing-listed-strip">
      <input
        type="checkbox"
        checked={listedToggle.checked}
        onChange={e => listedToggle.onChange(e.target.checked)}
      />
      <span className="listing-listed-strip-text">
        <span className="listing-listed-strip-title">Listed on marketplace?</span>
        <span className="text-muted-sm">
          {listedToggle.checked
            ? 'Marked live on the marketplace.'
            : 'Check after you finish a guided listing (Facebook / TCGplayer) outside the app.'}
        </span>
      </span>
    </label>
  ) : null;

  const formFields = (
    <div className="item-detail-form">
      <section className="item-detail-section" aria-labelledby="item-section-listing">
        {!hideSectionHeadings && <h3 id="item-section-listing" className="item-detail-section-title">
          {formSectionTitle}
        </h3>}
        <LabeledFieldWithCase
          label={compactEditor ? 'Title' : 'Listing title'}
          required={titleRequired}
          placeholder={titlePlaceholder}
          value={titleValue}
          onChange={onTitleChange}
          onFormatted={onTitleFormatted}
          onFormatSelect={onTitleFormatSelect}
          hint={titleHint}
          headerActions={compactEditor ? titleActions : undefined}
          readOnly={readOnly}
        />
        {!compactEditor && titleActions}

        <LabeledFieldWithCase
          label="Description"
          multiline
          rows={5}
          placeholder={descriptionPlaceholder}
          value={descriptionValue}
          onChange={onDescriptionChange}
          onFormatted={onDescriptionFormatted}
          onFormatSelect={onDescriptionFormatSelect}
          hint={descriptionHint}
          headerActions={compactEditor ? descriptionActions : undefined}
          readOnly={readOnly}
        />
        {!compactEditor && descriptionActions}

        {conditionQuantitySection ?? (
          onConditionChange &&
          onQuantityChange && (
            <ConditionQuantityFields
              condition={condition}
              quantity={quantity}
              onConditionChange={onConditionChange}
              onQuantityChange={onQuantityChange}
              readOnly={readOnly}
            />
          )
        )}

        {batchProgress &&
          !readOnly &&
          (batchProgress.remaining ?? 0) > 0 &&
          condition &&
          onApplyConditionToRemaining && (
            <button
              type="button"
              className="btn-link btn-sm batch-apply-condition-btn"
              onClick={() => onApplyConditionToRemaining(condition)}
            >
              Apply &ldquo;{condition}&rdquo; to remaining {batchProgress.remaining} item
              {batchProgress.remaining !== 1 ? 's' : ''}
            </button>
          )}
      </section>

      {(showPricingFields || matchInsight) && <section className="item-detail-section item-detail-section--match" aria-labelledby="item-section-match">
        {!hideSectionHeadings && <h3 id="item-section-match" className="item-detail-section-title">Match &amp; price</h3>}
        {matchInsight}
        {showPricingFields && <ListingPricingFields
          marketPrice={marketPrice}
          product={product}
          selectedMarketPriceSource={selectedMarketPriceSource}
          onMarketPriceSourceChange={source => onSelectedMarketPriceSourceChange(source)}
          onMarketPricePreferenceChange={onMarketPricePreferenceChange}
          pricingMode={pricingMode}
          percentBelow={percentBelow}
          manualPrice={manualPrice}
          finalPrice={finalPrice}
          onPricingModeChange={onPricingModeChange}
          onPercentBelowChange={onPercentBelowChange}
          onManualPriceChange={onManualPriceChange}
          readOnly={readOnly}
        />}
      </section>}

      {afterForm && compactEditor ? <section className="compact-editor-tags" aria-label="Tags">{afterForm}</section> : afterForm ? (
        <section className="item-detail-section" aria-labelledby="item-section-tags">
          <h3 id="item-section-tags" className="item-detail-section-title">
            Tags
          </h3>
          {afterForm}
        </section>
      ) : null}
    </div>
  );

  const imageBlock = (
    <>
      {imageMissingBanner}
      {imageActions}
      <ProductImagePicker
        candidates={imageCandidates}
        selection={imageSelection}
        onChange={onImageChange}
        alt={imageAlt}
        readOnly={readOnly}
        variant={imageVariant}
      />
      {mediaAside}
    </>
  );

  const formColumn = (
    <div className="item-detail-form-column">
      {beforeForm}
      {formFields}
    </div>
  );

  const bodyContent = (
    <>
      {beforeBody}

      {compactEditor ? (
        <div className="compact-item-editor">
          <aside className="compact-editor-context">
            {beforeForm}
            <section className="compact-editor-image-section" aria-label="Item photos">
              <h3 className="item-detail-section-title">Alternative images</h3>
              <div className="compact-editor-images">{imageBlock}</div>
            </section>
          </aside>
          <div className="compact-editor-form">
            {formFields}
            {compactAfterForm}
          </div>
        </div>
      ) : layout === 'split' ? (
        <div className="item-detail-layout">
          <div className="item-detail-media">{imageBlock}</div>
          {formColumn}
        </div>
      ) : (
        <>
          {imageBlock}
          <section className="photo-review-section photo-review-form">{formColumn}</section>
        </>
      )}
    </>
  );

  const footerContent = (
    <>
      {listedStrip}
      <div className="photo-review-footer-main">
        <div className="photo-review-footer-start">
          {footerBefore}
          {onDelete && (
            <button
              type="button"
              className="btn-danger-ghost"
              aria-label="Remove item"
              title="Remove item"
              onClick={onDelete}
              disabled={primaryBusy}
            >
              <Trash2 size={16} aria-hidden="true" />
              <span>{deleteLabel}</span>
            </button>
          )}
        </div>
        <div className="modal-footer-actions">
          {batchProgress && batchProgress.total > 1 && (
            <span className="photo-batch-footer-progress photo-batch-footer-progress--desktop">
              {batchLabel} {batchProgress.current} of {batchProgress.total}
            </span>
          )}
          {primaryDisabledReason && !primaryBusy && (
            <span className="modal-footer-blocker">{primaryDisabledReason}</span>
          )}
          <button type="button" className="btn-ghost" onClick={onSecondary} disabled={primaryBusy}>
            {secondaryLabel}
          </button>
          {footerMiddle}
          {primaryLabel && onPrimary && (
            <button
              type="button"
              className="btn-primary"
              onClick={onPrimary}
              disabled={primaryBusy || Boolean(primaryDisabledReason)}
              aria-busy={primaryBusy || undefined}
            >
              {primaryBusy ? primaryBusyLabel : primaryLabel}
            </button>
          )}
        </div>
      </div>
    </>
  );

  const titleExtra = (
    <div className="item-modal-header-extra">
      {showPriceSummary && priceSummary}
      {batchProgress && batchProgress.total > 1 ? (
        <>
          {headerExtra}
          <span className="photo-review-batch-badge">
            {batchProgress.current}/{batchProgress.total}
          </span>
        </>
      ) : (
        headerExtra
      )}
    </div>
  );

  return (
    <Modal
      wide
      overlayClassName={overlayClassName}
      className={`item-detail-modal${modalClassName ? ` ${modalClassName}` : ''}`}
      headerClassName="photo-review-header"
      headerInnerClassName="photo-review-header-text"
      subtitleClassName="photo-review-subtitle"
      title={title}
      subtitle={subtitle}
      titleExtra={titleExtra}
      bodyClassName="item-detail-body photo-review-body"
      footerClassName="photo-review-footer"
      footer={footerContent}
      footerAfter={footerAfter}
      afterPanel={afterModal}
      onClose={onClose}
      dangerous={dangerous}
      closeOnOverlayClick={!dangerous}
    >
      {bodyContent}
    </Modal>
  );
}
