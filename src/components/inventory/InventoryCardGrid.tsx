'use client';

import type { UserItemWithCatalog } from '@/types';
import { MoreHorizontal } from 'lucide-react';
import { getItemImageUrl, getItemTitle } from '@/utils/items';
import { resolveItemMarketPrice } from '@/utils/marketPrice';
import { ItemTagBadges } from './ItemTagBadges';
import { getAttentionLabel, getAttentionTone } from './inventoryPresentation';

interface InventoryCardGridProps {
  items: UserItemWithCatalog[];
  onSelect: (item: UserItemWithCatalog) => void;
  onRemove: (id: string) => void;
  selectedIds?: Set<string>;
  onToggleSelect?: (id: string) => void;
  onToggleSelectAll?: () => void;
  selectable?: boolean;
  allowRemove?: boolean;
}

export function InventoryCardGrid({
  items, onSelect, onRemove, selectedIds, onToggleSelect, onToggleSelectAll,
  selectable = false, allowRemove = true,
}: InventoryCardGridProps) {
  const allSelected = selectable && items.length > 0 && items.every(i => selectedIds?.has(i.id));
  const someSelected = selectable && !allSelected && items.some(i => selectedIds?.has(i.id));
  return (
    <div className="inventory-grid-wrap">
      {selectable && <div className="inventory-grid-select-all">
        <label className="inventory-grid-select-all-label">
          <input type="checkbox" checked={allSelected} ref={el => { if (el) el.indeterminate = someSelected; }}
            onChange={() => onToggleSelectAll?.()} />
          Select this page
        </label>
      </div>}
      <div className="inventory-grid manage-card-grid">
        {items.map(item => {
          const image = getItemImageUrl(item);
          const attention = getAttentionLabel(item);
          const attentionTone = getAttentionTone(item);
          const market = resolveItemMarketPrice(item);
          const checked = selectedIds?.has(item.id) ?? false;
          return <article key={item.id} className={'inventory-card manage-item-card' + (checked ? ' inventory-card--selected' : '')}>
            <div className="manage-card-top">
              {selectable && <label className="manage-card-select"><input type="checkbox" checked={checked}
                onChange={() => onToggleSelect?.(item.id)} aria-label={`Select ${getItemTitle(item)}`} /></label>}
              {allowRemove && <details className="manage-card-menu">
                <summary aria-label={`Actions for ${getItemTitle(item)}`} title={`Actions for ${getItemTitle(item)}`}>
                  <MoreHorizontal size={17} aria-hidden="true" />
                </summary>
                <button type="button" className="btn-danger-ghost btn-sm" onClick={() => onRemove(item.id)}>Remove</button>
              </details>}
            </div>
            <button type="button" className="manage-card-image" onClick={() => onSelect(item)} aria-label={`Edit ${getItemTitle(item)}`}>
              {image ? <img src={image} alt="" loading="lazy" /> : <span>No image</span>}
            </button>
            <div className="manage-card-content">
              <button type="button" className="inventory-title-button" onClick={() => onSelect(item)}>{getItemTitle(item)}</button>
              <div className="manage-card-prices"><strong>{item.price > 0 ? `$${item.price.toFixed(2)}` : 'No price'}</strong><span>Qty {item.quantity}</span></div>
              <p className="text-muted-sm">{item.condition || 'No condition'}{market != null ? ` · Market $${market.toFixed(2)}` : ''}</p>
              {attention && <span className={`inventory-attention inventory-attention--${attentionTone}`}>{attention}</span>}
              <ItemTagBadges userItemId={item.id} maxVisible={2} />
            </div>
          </article>;
        })}
      </div>
    </div>
  );
}
