'use client';

import type { UserItemWithCatalog } from '@/types';
import { MARKETPLACE_LABELS } from '@/types';
import { getItemTitle, getItemUpc } from '@/utils/items';
import { getLookupStatusLabel, getWorkflowStatusLabel } from '@/utils/items';
import { ItemTagBadges } from './ItemTagBadges';

export type InventorySortField = 'title' | 'price' | 'quantity' | 'updated';
export type InventorySortDir = 'asc' | 'desc';

interface InventoryTableProps {
  items: UserItemWithCatalog[];
  onSelect: (item: UserItemWithCatalog) => void;
  onRemove: (id: string) => void;
  selectedIds?: Set<string>;
  onToggleSelect?: (id: string) => void;
  onToggleSelectAll?: () => void;
  selectable?: boolean;
  allowRemove?: boolean;
  sortField?: InventorySortField;
  sortDir?: InventorySortDir;
  onSortChange?: (field: InventorySortField) => void;
}

function ariaSortValue(
  field: InventorySortField,
  sortField?: InventorySortField,
  sortDir?: InventorySortDir,
): 'ascending' | 'descending' | 'none' {
  if (sortField !== field) return 'none';
  return sortDir === 'asc' ? 'ascending' : 'descending';
}

function SortHeader({
  label,
  field,
  sortField,
  sortDir,
  onSortChange,
}: {
  label: string;
  field: InventorySortField;
  sortField?: InventorySortField;
  sortDir?: InventorySortDir;
  onSortChange?: (field: InventorySortField) => void;
}) {
  const active = sortField === field;
  const indicator = active ? (sortDir === 'asc' ? ' ↑' : ' ↓') : '';

  if (!onSortChange) {
    return <th>{label}</th>;
  }

  return (
    <th aria-sort={ariaSortValue(field, sortField, sortDir)}>
      <button
        type="button"
        className={`items-table-sort${active ? ' items-table-sort--active' : ''}`}
        onClick={() => onSortChange(field)}
      >
        {label}
        {indicator}
      </button>
    </th>
  );
}

export function InventoryTable({
  items,
  onSelect,
  onRemove,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  selectable = false,
  allowRemove = true,
  sortField,
  sortDir,
  onSortChange,
}: InventoryTableProps) {
  const allSelected = selectable && items.length > 0 && items.every(i => selectedIds?.has(i.id));
  const someSelected =
    selectable && items.length > 0 && !allSelected && items.some(i => selectedIds?.has(i.id));

  return (
    <div className="items-table-wrapper">
      <table className="items-table">
        <thead>
          <tr>
            {selectable && (
              <th style={{ width: 40 }}>
                <input
                  type="checkbox"
                  checked={allSelected}
                  ref={el => {
                    if (el) el.indeterminate = someSelected;
                  }}
                  onChange={() => onToggleSelectAll?.()}
                  aria-label="Select all on this page"
                />
              </th>
            )}
            <SortHeader
              label="Title"
              field="title"
              sortField={sortField}
              sortDir={sortDir}
              onSortChange={onSortChange}
            />
            <th>UPC</th>
            <SortHeader
              label="Price"
              field="price"
              sortField={sortField}
              sortDir={sortDir}
              onSortChange={onSortChange}
            />
            <SortHeader
              label="Qty"
              field="quantity"
              sortField={sortField}
              sortDir={sortDir}
              onSortChange={onSortChange}
            />
            <th>Tags</th>
            <th>Status</th>
            <th>Lookup</th>
            <th>Platforms</th>
            <SortHeader
              label="Updated"
              field="updated"
              sortField={sortField}
              sortDir={sortDir}
              onSortChange={onSortChange}
            />
            {allowRemove && <th />}
          </tr>
        </thead>
        <tbody>
          {items.map(item => {
            const upc = getItemUpc(item);
            const updated = item.updatedAt
              ? new Date(item.updatedAt).toLocaleDateString()
              : '—';
            return (
              <tr
                key={item.id}
                className="row--clickable"
                onClick={() => onSelect(item)}
              >
                {selectable && (
                  <td onClick={e => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={selectedIds?.has(item.id) ?? false}
                      onChange={() => onToggleSelect?.(item.id)}
                      aria-label={`Select ${getItemTitle(item)}`}
                    />
                  </td>
                )}
                <td>
                  <span style={{ fontWeight: 500 }}>{getItemTitle(item)}</span>
                </td>
                <td className="text-muted" title={upc ?? undefined}>
                  {upc ?? '—'}
                </td>
                <td>${item.price.toFixed(2)}</td>
                <td>{item.quantity}</td>
                <td onClick={e => e.stopPropagation()}>
                  <ItemTagBadges userItemId={item.id} />
                </td>
                <td>{getWorkflowStatusLabel(item.workflowStatus)}</td>
                <td className="text-muted">{getLookupStatusLabel(item.lookupStatus)}</td>
                <td className="text-muted">
                  {Object.keys(item.marketplaceListings)
                    .map(p => MARKETPLACE_LABELS[p as keyof typeof MARKETPLACE_LABELS] ?? p)
                    .join(', ') || '—'}
                </td>
                <td className="text-muted">{updated}</td>
                {allowRemove && (
                  <td>
                    <button
                      type="button"
                      className="btn-ghost btn-sm"
                      onClick={e => {
                        e.stopPropagation();
                        onRemove(item.id);
                      }}
                    >
                      Remove
                    </button>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
