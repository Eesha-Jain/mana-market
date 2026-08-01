'use client';

import type { Product } from '@/types';
import { formatPrice, getMarketPriceSourceLabel } from '@/utils/search';
import { Modal } from '@/components/ui/Modal';

interface AmbiguousModalProps {
  query: string;
  results: Product[];
  onSelect: (product: Product) => void;
  onClose: () => void;
  /** Set when opening on top of another modal so it stacks above it. */
  overlayClassName?: string;
  subtitle?: string;
  /** Block Escape / overlay dismiss (e.g. entry review with stubbed drafts). */
  dangerous?: boolean;
}

export function AmbiguousModal({
  query,
  results,
  onSelect,
  onClose,
  overlayClassName,
  subtitle,
  dangerous = false,
}: AmbiguousModalProps) {
  return (
    <Modal
      wide
      title="Multiple matches found"
      subtitle={
        subtitle ??
        `"${query}" matched ${results.length} products — pick the exact product, then review listing details.`
      }
      onClose={onClose}
      overlayClassName={overlayClassName}
      bodyClassName="ambiguous-grid"
      dangerous={dangerous}
      closeOnOverlayClick={!dangerous}
    >
      {results.map((product, i) => {
        const img = product.imageUrls[0];

        return (
          <button
            key={`${product.title}-${i}`}
            className="ambiguous-card"
            onClick={() => onSelect(product)}
          >
            {img ? (
              <img
                src={img}
                alt={product.title}
                className="ambiguous-card-img ambiguous-card-img--product"
                loading="lazy"
              />
            ) : (
              <div className="ambiguous-card-img ambiguous-card-img--placeholder">📦</div>
            )}
            <div className="ambiguous-card-info">
              <span className="ambiguous-card-name">{product.title}</span>
              {product.brand && <span className="ambiguous-card-set">{product.brand}</span>}
              {product.upc && <span className="ambiguous-card-set">UPC: {product.upc}</span>}
              <span className="ambiguous-card-price-label">Market price</span>
              <span className="ambiguous-card-price">
                {formatPrice(product.marketPrice ?? null)}
              </span>
              {product.marketPrice != null && product.marketPriceSource && (
                <span className="ambiguous-card-set">
                  {getMarketPriceSourceLabel(product.marketPriceSource)}
                </span>
              )}
            </div>
          </button>
        );
      })}
    </Modal>
  );
}
