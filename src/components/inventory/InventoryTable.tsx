'use client';

import { useEffect, useState } from 'react';
import { Columns3 } from 'lucide-react';
import type { UserItemWithCatalog } from '@/types';
import { MARKETPLACE_LABELS } from '@/types';
import { getItemImageUrl, getItemTitle, getItemUpc } from '@/utils/items';
import { resolveItemMarketPrice } from '@/utils/marketPrice';
import { ItemTagBadges } from './ItemTagBadges';
import { InlineInventoryValue } from './InlineInventoryValue';
import { getAttentionLabel, getAttentionTone, type QuickItemUpdates } from './inventoryPresentation';

export type InventorySortField = 'title' | 'price' | 'quantity' | 'updated';
export type InventorySortDir = 'asc' | 'desc';

type OptionalColumn = 'price' | 'quantity' | 'attention' | 'market' | 'upc' | 'tags' | 'platforms' | 'updated';
type ColumnVisibility = Record<OptionalColumn, boolean>;

const COLUMN_PREFERENCE_KEY = 'mana-market:manage-table-columns:v1';
const DEFAULT_COLUMNS: ColumnVisibility = {
  price: true,
  quantity: true,
  attention: true,
  market: true,
  upc: true,
  tags: true,
  platforms: true,
  updated: true,
};

const COLUMN_LABELS: Record<OptionalColumn, string> = {
  price: 'Your price',
  quantity: 'Quantity',
  attention: 'Needs attention',
  market: 'Market price',
  upc: 'UPC',
  tags: 'Tags',
  platforms: 'Platforms',
  updated: 'Updated',
};

export interface InventoryTableProps {
  items: UserItemWithCatalog[];
  onSelect: (item: UserItemWithCatalog) => void;
  onUpdate?: (item: UserItemWithCatalog, updates: QuickItemUpdates) => Promise<void>;
  selectedIds?: Set<string>;
  onToggleSelect?: (id: string) => void;
  onToggleSelectAll?: () => void;
  selectable?: boolean;
  sortField?: InventorySortField;
  sortDir?: InventorySortDir;
  onSortChange?: (field: InventorySortField) => void;
}

export function InventoryTable({
  items, onSelect, onUpdate, selectedIds, onToggleSelect, onToggleSelectAll,
  selectable = false, sortField, sortDir, onSortChange,
}: InventoryTableProps) {
  const [visibleColumns, setVisibleColumns] = useState<ColumnVisibility>(DEFAULT_COLUMNS);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(COLUMN_PREFERENCE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<ColumnVisibility>;
        setVisibleColumns(current => ({
          ...current,
          ...Object.fromEntries(Object.keys(DEFAULT_COLUMNS).map(key => [key, typeof parsed[key as OptionalColumn] === 'boolean' ? parsed[key as OptionalColumn] : current[key as OptionalColumn]])),
        }));
      }
    } catch {
      // Keep the all-columns default if storage is unavailable or malformed.
    } finally {
      setPreferencesLoaded(true);
    }
  }, []);
  useEffect(() => {
    if (!preferencesLoaded) return;
    try {
      window.localStorage.setItem(COLUMN_PREFERENCE_KEY, JSON.stringify(visibleColumns));
    } catch {
      // The visible choice still works for this session when storage is unavailable.
    }
  }, [preferencesLoaded, visibleColumns]);

  const toggleColumn = (column: OptionalColumn) => {
    setVisibleColumns(current => ({ ...current, [column]: !current[column] }));
  };
  const showAllColumns = () => setVisibleColumns(DEFAULT_COLUMNS);
  const allSelected = selectable && items.length > 0 && items.every(i => selectedIds?.has(i.id));
  const someSelected = selectable && !allSelected && items.some(i => selectedIds?.has(i.id));
  const sortHeader = (label: string, field: InventorySortField) => (
    <th scope="col" aria-sort={sortField === field ? sortDir === 'asc' ? 'ascending' : 'descending' : 'none'}>
      {onSortChange ? <button type="button" className="items-table-sort" onClick={() => onSortChange(field)}>
        {label}{sortField === field ? sortDir === 'asc' ? ' ↑' : ' ↓' : ''}
      </button> : label}
    </th>
  );
  return (
    <div className="inventory-table-view">
      <div className="table-view-tools">
        <details className="table-columns-menu">
          <summary><Columns3 size={15} aria-hidden="true" /> Columns</summary>
          <div className="table-columns-popover">
            <div className="table-columns-heading">
              <strong>Visible columns</strong>
              <button type="button" className="btn-link btn-sm" onClick={showAllColumns}>Show all</button>
            </div>
            {(Object.keys(COLUMN_LABELS) as OptionalColumn[]).map(column => (
              <label className="table-column-option" key={column}>
                <input type="checkbox" checked={visibleColumns[column]} onChange={() => toggleColumn(column)} />
                <span>{COLUMN_LABELS[column]}</span>
              </label>
            ))}
            <p className="text-muted-sm">Your choices are saved on this device.</p>
          </div>
        </details>
      </div>
      <div className="items-table-wrapper" role="region" aria-label="Inventory table; scroll horizontally for more columns" tabIndex={0}>
        <table className="items-table manage-inventory-table">
          <thead><tr>
            {selectable && <th scope="col"><input type="checkbox" checked={allSelected}
              ref={el => { if (el) el.indeterminate = someSelected; }}
              onChange={() => onToggleSelectAll?.()} aria-label="Select all on this page" /></th>}
            {sortHeader('Listing', 'title')}
            {visibleColumns.price && sortHeader('Your price', 'price')}
            {visibleColumns.quantity && sortHeader('Qty', 'quantity')}
            {visibleColumns.attention && <th scope="col">Needs attention</th>}
            {visibleColumns.market && <th scope="col">Market</th>}
            {visibleColumns.upc && <th scope="col">UPC</th>}
            {visibleColumns.tags && <th scope="col">Tags</th>}
            {visibleColumns.platforms && <th scope="col">Platforms</th>}
            {visibleColumns.updated && sortHeader('Updated', 'updated')}
          </tr></thead>
          <tbody>{items.map(item => {
            const attention = getAttentionLabel(item);
            const attentionTone = getAttentionTone(item);
            const market = resolveItemMarketPrice(item);
            const image = getItemImageUrl(item);
            return <tr key={item.id} className={selectedIds?.has(item.id) ? 'inventory-row-selected' : ''}>
              {selectable && <td><input type="checkbox" checked={selectedIds?.has(item.id) ?? false}
                onChange={() => onToggleSelect?.(item.id)} aria-label={`Select ${getItemTitle(item)}`} /></td>}
              <td>
                <div className="manage-listing-cell">
                  {image ? <img className="manage-listing-thumb" src={image} alt="" loading="lazy" /> : null}
                  <div className="manage-listing-copy">
                    <button type="button" className="inventory-title-button" onClick={() => onSelect(item)}>{getItemTitle(item)}</button>
                    <span className="manage-listing-meta">{item.condition || 'Condition not set'}</span>
                  </div>
                </div>
              </td>
              {visibleColumns.price && <td className="manage-price-cell">{onUpdate ? <InlineInventoryValue item={item} field="price" onUpdate={onUpdate} /> : item.price > 0 ? `$${item.price.toFixed(2)}` : '—'}</td>}
              {visibleColumns.quantity && <td>{onUpdate ? <InlineInventoryValue item={item} field="quantity" onUpdate={onUpdate} /> : item.quantity}</td>}
              {visibleColumns.attention && <td>{attention ? <span className={`inventory-attention inventory-attention--${attentionTone}`}>{attention}</span> : <span className="text-muted">—</span>}</td>}
              {visibleColumns.market && <td>{market != null ? `$${market.toFixed(2)}` : '—'}</td>}
              {visibleColumns.upc && <td>{getItemUpc(item) ?? '—'}</td>}
              {visibleColumns.tags && <td><ItemTagBadges userItemId={item.id} /></td>}
              {visibleColumns.platforms && <td>{Object.keys(item.marketplaceListings).map(p => MARKETPLACE_LABELS[p as keyof typeof MARKETPLACE_LABELS] ?? p).join(', ') || '—'}</td>}
              {visibleColumns.updated && <td>{item.updatedAt ? new Date(item.updatedAt).toLocaleDateString() : '—'}</td>}
            </tr>;
          })}</tbody>
        </table>
      </div>
    </div>
  );
}
