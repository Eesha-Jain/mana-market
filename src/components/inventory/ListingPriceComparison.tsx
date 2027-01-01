'use client';

import type { Product } from '@/types';
import {
  getMarketPriceOptionId,
  getMarketPriceOptions,
  getMarketPriceSourceUrl,
  optionDisplayLabel,
  formatOfferUpdatedAt,
} from '@/utils/marketPrice';
import { formatPrice } from '@/utils/productApi';
import { EbayComparisons } from './EbayComparisons';

function MarketplaceListingLinks({ product }: { product: Product | null | undefined }) {
  if (!product) return null;
  const title = product.title.trim();
  if (!title) return null;

  const amazonUrl = product.amazonSearchUrl || (product.asin
    ? `https://www.amazon.com/dp/${encodeURIComponent(product.asin)}`
    : `https://www.amazon.com/s?k=${encodeURIComponent(title)}`);
  const amazonPrice = getMarketPriceOptions(product).find(option => option.source === 'amazon_retail')?.price;
  const ebayUrl = `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(title)}&_sacat=2536&LH_BIN=1&LH_ItemCondition=1000`;

  return (
    <div className="marketplace-listing-links" aria-label="Marketplace listings">
      <a href={amazonUrl} target="_blank" rel="noopener noreferrer">
        {amazonPrice != null
          ? `Amazon · ${formatPrice(amazonPrice)} ↗`
          : product.asin ? 'Open Amazon product ↗' : 'Search Amazon ↗'}
      </a>
      <a href={ebayUrl} target="_blank" rel="noopener noreferrer">Search eBay ↗</a>
    </div>
  );
}

export function ListingPriceComparison({
  product,
  price,
  marketPrice,
  onUsePrice,
  selectedSource,
  onSelectMarketSource,
  compact = false,
  showEbayListings = true,
}: {
  product: Product | null | undefined;
  price: number | null;
  marketPrice?: number | null;
  onUsePrice?: (price: number) => void;
  selectedSource?: string;
  onSelectMarketSource?: (source: string) => void;
  compact?: boolean;
  showEbayListings?: boolean;
}) {
  const options = getMarketPriceOptions(product).filter(option => Number.isFinite(option.price) && option.price > 0);
  if (!options.length) return <div className={compact ? 'listing-price-comparison--compact' : undefined}>
    <p className="text-muted-sm">No market price available yet.</p>
    <MarketplaceListingLinks product={product} />
    {showEbayListings && product?.title && <EbayComparisons key={product.title} title={product.title} />}
  </div>;
  const first = options.find(option => option.price === marketPrice) ?? options[0]!;
  const activeSource = selectedSource ?? getMarketPriceOptionId(first);
  const difference = price != null && price > 0 ? Math.round((price - first.price) * 100) / 100 : null;

  if (compact) {
    return (
      <section className="listing-price-comparison listing-price-comparison--compact" aria-label="Existing market prices">
        <MarketplaceListingLinks product={product} />
        <div className="market-source-compact-list">
          {options.map(option => {
            const id = getMarketPriceOptionId(option);
            const selected = id === activeSource;
            const url = getMarketPriceSourceUrl(product, id);
            const content = <><span>{optionDisplayLabel(option)}</span><strong>{formatPrice(option.price)}</strong></>;
            return (
              <div className={`market-source-compact-row${selected ? ' is-selected' : ''}`} key={id}>
                {onSelectMarketSource ? (
                  <button type="button" className="market-source-compact-select" aria-pressed={selected} onClick={() => onSelectMarketSource(id)}>{content}</button>
                ) : <div className="market-source-compact-select">{content}</div>}
                {url && <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`View ${optionDisplayLabel(option)} source`}>↗</a>}
              </div>
            );
          })}
        </div>
        {showEbayListings && product?.title && <EbayComparisons key={product.title} title={product.title} />}
      </section>
    );
  }

  return (
    <section className="listing-price-comparison" aria-label="Market price comparison">
      <div className="comparison-summary">
        <div><span>Your price</span><strong>{price != null && price > 0 ? formatPrice(price) : 'Not set'}</strong></div>
        <div><span>{optionDisplayLabel(first)}</span><strong>{formatPrice(first.price)}</strong></div>
        {difference != null && <div><span>Difference</span><strong>{difference === 0 ? 'Same price' : formatPrice(Math.abs(difference)) + (difference > 0 ? ' above' : ' below')}</strong></div>}
      </div>
      <MarketplaceListingLinks product={product} />
      <div className="market-source-chips" aria-label="Available market prices">
        {options.map(option => {
          const id = getMarketPriceOptionId(option);
          const selected = id === activeSource;
          const chip = <><span>{optionDisplayLabel(option)}</span><strong>{formatPrice(option.price)}</strong></>;
          return onSelectMarketSource ? (
            <button key={id} type="button" className="market-source-chip" aria-pressed={selected}
              onClick={() => onSelectMarketSource(id)} title={`Use ${optionDisplayLabel(option)} market price, ${formatPrice(option.price)}`}>
              {chip}
            </button>
          ) : <span key={id} className={`market-source-chip${selected ? ' is-selected' : ''}`}>{chip}</span>;
        })}
      </div>
      <details>
        <summary>Compare market prices and sources ({options.length})</summary>
        <ul className="comparison-sources">
          {options.map(option => {
            const id = getMarketPriceOptionId(option);
            const url = getMarketPriceSourceUrl(product, id);
            const updated = formatOfferUpdatedAt(option.updatedAt);
            return (
              <li key={id}>
                <div>
                  <strong>{optionDisplayLabel(option)} · {formatPrice(option.price)}</strong>
                  {option.note && <span>{option.note}</span>}
                  {option.priceRange && <span>Range {formatPrice(option.priceRange.low)}–{formatPrice(option.priceRange.high)}</span>}
                  {option.sampleSize != null && <span>{option.sampleSize} offers</span>}
                  {option.soldCount != null && <span>{option.soldCount} sold</span>}
                  {updated && <span>{updated}</span>}
                </div>
                <div className="comparison-source-actions">
                  {url && <a href={url} target="_blank" rel="noopener noreferrer">View source ↗</a>}
                  {onUsePrice && <button type="button" className="btn-secondary btn-sm" onClick={() => onUsePrice(option.price)}>Use price</button>}
                </div>
              </li>
            );
          })}
        </ul>
      </details>
      {product?.title && <EbayComparisons key={product.title} title={product.title} />}
    </section>
  );
}
