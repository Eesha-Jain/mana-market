'use client';

import type { Product } from '@/types';
import {
  formatPrice,
  formatPriceRange,
  getMarketPriceSourceLabel,
  getProductMarketPrice,
} from '@/utils/productApi';
import { getAmazonProductUrl, getUpcCatalogUrl } from '@/utils/marketPrice';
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
  onPickDifferent?: () => void;
  onRefresh?: () => void;
  refreshing?: boolean;
}

export function ProductMatchInsight({
  product,
  marketPrice,
  marketSourceLabel,
  upc,
  emptyMessage,
  staleWarning,
  onPickDifferent,
  onRefresh,
  refreshing = false,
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

  return (
    <div className="product-match-panel">
      <div className="product-match-panel-head">
        <span className="product-match-panel-label">Online match</span>
        <div className="product-match-panel-actions">
          {onRefresh && (
            <button
              type="button"
              className="btn-ghost btn-sm product-match-panel-change"
              onClick={onRefresh}
              disabled={refreshing}
            >
              {refreshing ? 'Looking up…' : 'Refresh'}
            </button>
          )}
          {onPickDifferent && (
            <button
              type="button"
              className="btn-link btn-sm product-match-panel-change"
              onClick={onPickDifferent}
            >
              Change
            </button>
          )}
        </div>
      </div>

      {!product ? (
        <>
          {displayUpc && (
            <div className="product-match-identifiers">
              <span className="badge badge--gray" title="UPC you entered or scanned">
                UPC {displayUpc}
              </span>
            </div>
          )}
          <p className="product-match-panel-empty">
            {emptyMessage ||
              'No online match yet. Refresh to try Amazon & UPC again, or fill in details manually.'}
          </p>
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
                <span className="product-match-panel-source">{sourceLabel}</span>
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

          <ProductExternalLinks
            amazonUrl={getAmazonProductUrl(product)}
            upcUrl={getUpcCatalogUrl(product)}
            ebaySearchUrl={product.ebaySearchUrl}
            tcgplayerUrl={product.tcgplayerUrl}
          />
        </>
      )}
    </div>
  );
}
