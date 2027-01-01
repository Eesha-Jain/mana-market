'use client';

import type { ReactNode } from 'react';
import type { Product } from '@/types';
import {
  formatPrice,
  formatPriceRange,
  getMarketPriceSourceLabel,
  getProductMarketPrice,
} from '@/utils/productApi';
import {
  getAmazonProductUrl,
  getMarketPriceOptionId,
  getMarketPriceOptions,
  getMarketPriceSourceUrl,
  getUpcCatalogUrl,
  optionDisplayLabel,
} from '@/utils/marketPrice';
import { ProductExternalLinks } from './ProductExternalLinks';

interface ProductMatchInsightProps {
  product?: Product | null;
  /** When set, overrides the static product.marketPrice (updates with source picker). */
  marketPrice?: number | null;
  /** Display label for the active market source. */
  marketSourceLabel?: string;
  /** UPC entered/scanned by the user (shown when the match has none, or in empty state). */
  upc?: string | null;
  /** Soft message when lookup failed or found nothing (shown in empty state). */
  emptyMessage?: string;
  /** Warning shown above a match that a refresh could not confirm. */
  staleWarning?: string;
  /** Status line when a background lookup is still pending (Idle / Searching). */
  pendingMessage?: string;
  /** Editable Amazon/UPC search text — always shown when lookup is available. */
  searchQuery?: string;
  onSearchQueryChange?: (value: string) => void;
  onPickDifferent?: () => void;
  onRefresh?: () => void;
  refreshing?: boolean;
  /** Hide the search field (e.g. read-only modal). */
  searchReadOnly?: boolean;
  compact?: boolean;
}

function MatchDisclosure({ compact, expanded, label, children }: {
  compact: boolean; expanded: boolean; label: string; children: ReactNode;
}) {
  return compact ? <details className="editor-section" open={expanded || undefined}>
    <summary>{label}</summary>{children}
  </details> : <>{children}</>;
}

export function ProductMatchInsight({
  product,
  marketPrice,
  marketSourceLabel,
  upc,
  emptyMessage,
  staleWarning,
  pendingMessage,
  searchQuery,
  onSearchQueryChange,
  onPickDifferent,
  onRefresh,
  refreshing = false,
  searchReadOnly = false,
  compact = false,
}: ProductMatchInsightProps) {
  const market = product
    ? marketPrice !== undefined
      ? marketPrice
      : getProductMarketPrice(product)
    : null;
  const priceRange = product ? formatPriceRange(product.priceRange) : null;
  const sourceLabel =
    marketSourceLabel ?? (product ? getMarketPriceSourceLabel(product.marketPriceSource) : undefined);
  const displayUpc = product?.upc?.trim() || upc?.trim() || '';
  // Sample size / unit note from whichever priced option the product settled on.
  const activeNote = product?.marketPriceOptions?.find(
    o => o.price === market && o.note,
  )?.note;
  const priceOptions = getMarketPriceOptions(product);

  const showSearch = onRefresh && searchQuery !== undefined && onSearchQueryChange;
  const showHelper = !product || Boolean(staleWarning) || Boolean(pendingMessage);

  return (
    <div className="product-match-panel">
      <div className="product-match-panel-head">
        <span className="product-match-panel-label">Online match</span>
        <div className="product-match-panel-actions">
          {onPickDifferent && (
            <button
              type="button"
              className="btn-link btn-sm product-match-panel-change"
              onClick={onPickDifferent}
            >
              Change match
            </button>
          )}
        </div>
      </div>

      {showSearch && (
        <MatchDisclosure compact={compact} expanded={!product || !!staleWarning || !!pendingMessage} label="Search for a different match">
        <div className="product-match-search">
          <label className="product-match-search-label" htmlFor="product-match-search-input">
            Search for
          </label>
          <div className="product-match-search-row">
            <input
              id="product-match-search-input"
              type="text"
              className="input product-match-search-input"
              value={searchQuery}
              onChange={e => onSearchQueryChange?.(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (!refreshing && !searchReadOnly) onRefresh?.();
                }
              }}
              disabled={refreshing || searchReadOnly}
              placeholder="Product name or keywords…"
              autoComplete="off"
            />
            <button
              type="button"
              className="btn-secondary btn-sm product-match-search-btn"
              onClick={onRefresh}
              disabled={refreshing || searchReadOnly || !searchQuery.trim()}
            >
              {refreshing ? 'Looking up…' : 'Look up'}
            </button>
          </div>
          {showHelper && (
            <p className="product-match-search-hint">
              Try a shorter product name if the spreadsheet title didn&apos;t match.
            </p>
          )}
        </div>
        </MatchDisclosure>
      )}

      {!showSearch && onRefresh && (
        <div className="product-match-panel-actions product-match-panel-actions--solo">
          <button
            type="button"
            className="btn-ghost btn-sm product-match-panel-change"
            onClick={onRefresh}
            disabled={refreshing}
          >
            {refreshing ? 'Looking up…' : 'Look up'}
          </button>
        </div>
      )}

      {pendingMessage && !product && (
        <p className="product-match-pending" role="status">
          {pendingMessage}
        </p>
      )}

      {!product ? (
        <>
          {displayUpc && (
            <div className="product-match-identifiers">
              <span className="badge badge--gray" title="UPC you entered or scanned">
                UPC {displayUpc}
              </span>
            </div>
          )}
          {!pendingMessage && (
            <p className="product-match-panel-empty">
              {emptyMessage ||
                'No online match yet. Look up again with a better search, or fill in details manually.'}
            </p>
          )}
        </>
      ) : (
        <>
          {staleWarning && (
            <p className="product-match-stale-warning" role="status">
              {staleWarning}
            </p>
          )}

          <p className="product-match-panel-title" title={product.title}>
            {product.title}
          </p>

          <div className="product-match-panel-meta">
            {(displayUpc || product.brand) && (
              <div className="product-match-identifiers">
                {displayUpc && (
                  <span className="badge badge--gray" title="Barcode used for lookup">
                    UPC {displayUpc}
                  </span>
                )}
                {product.brand && (
                  <span className="badge badge--gray">{product.brand}</span>
                )}
              </div>
            )}

            <div className="product-match-price-row">
              <div className="product-match-price-block">
                <span className="product-match-price-label">Market price</span>
                <strong className={`product-match-price${market == null ? ' product-match-price--unknown' : ''}`}>
                  {market != null ? formatPrice(market) : 'Not available'}
                </strong>
              </div>
              {market != null && (
                <div className="product-market-source-pills" aria-label="Available market prices">
                  {priceOptions.map(option => {
                    const id = getMarketPriceOptionId(option);
                    const url = getMarketPriceSourceUrl(product, id);
                    const active = option.price === market && optionDisplayLabel(option) === sourceLabel;
                    const content = <>{optionDisplayLabel(option)} <strong>{formatPrice(option.price)}</strong>{url && <span aria-hidden="true"> ↗</span>}</>;
                    return url ? (
                      <a key={id} className={`product-market-source-pill${active ? ' is-active' : ''}`} href={url} target="_blank" rel="noreferrer" title={`Open ${optionDisplayLabel(option)} listing`}>
                        {content}
                      </a>
                    ) : (
                      <span key={id} className={`product-market-source-pill${active ? ' is-active' : ''}`}>{content}</span>
                    );
                  })}
                </div>
              )}
            </div>

            {market == null && (
              <span className="product-match-panel-source">
                No sold-listing or catalog price found — use the links below to verify this product.
              </span>
            )}

            {priceRange && (
              <span className="product-match-panel-source">
                {market != null ? 'Typical range: ' : 'Catalog range: '}
                {priceRange}
              </span>
            )}

            {activeNote && (
              <span className="product-match-panel-source">{activeNote}</span>
            )}
          </div>

          <MatchDisclosure compact={compact} expanded={false} label="Product source links">
          <ProductExternalLinks
            amazonUrl={getAmazonProductUrl(product)}
            upcUrl={getUpcCatalogUrl(product)}
            ebaySearchUrl={product.ebaySearchUrl}
            tcgplayerUrl={product.tcgplayerUrl}
          />
          </MatchDisclosure>
        </>
      )}
    </div>
  );
}
