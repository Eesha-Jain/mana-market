'use client';

import type { UserItemWithCatalog } from '@/types';
import { InventoryCardGrid } from './InventoryCardGrid';
import {
  InventoryTable,
  type InventorySortDir,
  type InventorySortField,
} from './InventoryTable';
import type { InventoryViewMode } from './InventoryViewToggle';
import type { QuickItemUpdates } from './inventoryPresentation';

interface InventoryItemsViewProps {
  items: UserItemWithCatalog[];
  viewMode: InventoryViewMode;
  onSelect: (item: UserItemWithCatalog) => void;
  onRemove: (id: string) => void;
  onUpdate?: (item: UserItemWithCatalog, updates: QuickItemUpdates) => Promise<void>;
  selectedIds?: Set<string>;
  onToggleSelect?: (id: string) => void;
  onToggleSelectAll?: () => void;
  selectable?: boolean;
  allowRemove?: boolean;
  sortField?: InventorySortField;
  sortDir?: InventorySortDir;
  onSortChange?: (field: InventorySortField) => void;
}

export function InventoryItemsView({
  items,
  viewMode,
  onSelect,
  onRemove,
  onUpdate,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  selectable = false,
  allowRemove = true,
  sortField,
  sortDir,
  onSortChange,
}: InventoryItemsViewProps) {
  if (viewMode === 'cards') {
    return (
      <InventoryCardGrid
        items={items}
        onSelect={onSelect}
        onRemove={onRemove}
        selectedIds={selectedIds}
        onToggleSelect={onToggleSelect}
        onToggleSelectAll={onToggleSelectAll}
        selectable={selectable}
        allowRemove={allowRemove}
      />
    );
  }

  return (
    <InventoryTable
      items={items}
      onSelect={onSelect}
      onUpdate={onUpdate}
      selectedIds={selectedIds}
      onToggleSelect={onToggleSelect}
      onToggleSelectAll={onToggleSelectAll}
      selectable={selectable}
      sortField={sortField}
      sortDir={sortDir}
      onSortChange={onSortChange}
    />
  );
}
