'use client';

import { useTags } from '@/contexts/TagsContext';
import { ArrowUpDown, Search, SlidersHorizontal } from 'lucide-react';
import { TagFilter, type TagFilterValue } from './TagFilter';
import { InventoryViewToggle, type InventoryViewMode } from './InventoryViewToggle';
import type { InventorySortDir, InventorySortField } from './InventoryTable';

export function ManageFilters({
  activeTab,
  searchQuery,
  onSearchChange,
  needsAttentionOnly,
  onToggleNeedsAttention,
  needsAttentionCount,
  viewMode,
  onViewModeChange,
  tagFilter,
  onTagFilterChange,
  sortField,
  sortDir,
  onSortChange,
}: {
  activeTab: 'draft' | 'reviewed' | 'ready' | 'live';
  searchQuery: string;
  onSearchChange: (value: string) => void;
  needsAttentionOnly: boolean;
  onToggleNeedsAttention: () => void;
  needsAttentionCount: number;
  viewMode: InventoryViewMode;
  onViewModeChange: (mode: InventoryViewMode) => void;
  tagFilter: TagFilterValue;
  onTagFilterChange: (value: TagFilterValue) => void;
  sortField: InventorySortField;
  sortDir: InventorySortDir;
  onSortChange: (field: InventorySortField, dir: InventorySortDir) => void;
}) {
  const { tags } = useTags();
  const selectedTag = tagFilter === 'all' || tagFilter === 'untagged'
    ? null
    : tags.find(tag => tag.id === tagFilter) ?? null;
  const activeCount = Number(Boolean(searchQuery)) + Number(needsAttentionOnly) + Number(tagFilter !== 'all');
  const sortValue = `${sortField}:${sortDir}`;
  const sortLabel = new Map([
    ['updated:desc', 'Recently updated'], ['updated:asc', 'Oldest updated'],
    ['title:asc', 'Title A–Z'], ['title:desc', 'Title Z–A'],
    ['price:asc', 'Price low to high'], ['price:desc', 'Price high to low'],
    ['quantity:asc', 'Quantity low to high'], ['quantity:desc', 'Quantity high to low'],
  ]).get(sortValue) ?? 'Recently updated';

  const clearAll = () => {
    onSearchChange('');
    if (needsAttentionOnly) onToggleNeedsAttention();
    onTagFilterChange('all');
  };

  return (
    <section className="manage-filters" aria-label="Search and refine inventory">
      <div className="manage-filters-tools">
        <label className="manage-search-wrap">
          <Search size={17} strokeWidth={2} aria-hidden="true" />
          <input
            type="search"
            className="manage-search"
            placeholder="Search items by title, UPC, SKU…"
            value={searchQuery}
            onChange={event => onSearchChange(event.target.value)}
            aria-label="Search items"
          />
        </label>

        <details className="manage-filter-details">
          <summary aria-label={`Filters${activeCount ? `, ${activeCount} active` : ''}`}>
            <SlidersHorizontal size={16} aria-hidden="true" />
            Filters{activeCount ? <span className="manage-filter-count">{activeCount}</span> : null}
          </summary>
          <div className="manage-filter-popover">
            <div className="manage-filter-section">
              <span className="manage-filter-section-label">Attention</span>
              <button
                type="button"
                className={`manage-attention-option${needsAttentionOnly ? ' is-active' : ''}`}
                onClick={onToggleNeedsAttention}
                aria-pressed={needsAttentionOnly}
                title={activeTab === 'draft'
                  ? 'Items with uncertain matches, missing condition, or no price'
                  : 'Items with uncertain matches or missing condition'}
              >
                <span>Needs attention</span>
                <span className="manage-filter-option-count">{needsAttentionCount}</span>
              </button>
            </div>
            <div className="manage-filter-section">
              <span className="manage-filter-section-label">Tag</span>
              <TagFilter value={tagFilter} onChange={onTagFilterChange} />
            </div>
          </div>
        </details>

        {viewMode === 'cards' && <label className="manage-sort-control">
            <ArrowUpDown size={15} aria-hidden="true" />
            <span className="sr-only">Sort items</span>
            <select value={sortValue} onChange={event => {
              const [field, dir] = event.target.value.split(':');
              onSortChange(field as InventorySortField, dir as InventorySortDir);
            }} aria-label={`Sort items, currently ${sortLabel}`}>
              <option value="updated:desc">Recently updated</option>
              <option value="updated:asc">Oldest updated</option>
              <option value="title:asc">Title A–Z</option>
              <option value="title:desc">Title Z–A</option>
              <option value="price:asc">Price low to high</option>
              <option value="price:desc">Price high to low</option>
              <option value="quantity:asc">Quantity low to high</option>
              <option value="quantity:desc">Quantity high to low</option>
            </select>
          </label>}

        <details className="manage-display-details">
          <summary>Display</summary>
          <div className="manage-display-popover">
            <span className="manage-filter-section-label">Layout</span>
            <InventoryViewToggle value={viewMode} onChange={onViewModeChange} />
          </div>
        </details>
      </div>

      {activeCount > 0 && (
        <div className="manage-active-filters" aria-label="Active filters">
          <span className="manage-active-filter-label">Filtered by</span>
          {searchQuery && <button type="button" className="manage-filter-chip" onClick={() => onSearchChange('')}>
            <span>Search: {searchQuery}</span><span aria-hidden="true">×</span><span className="sr-only">Clear search filter</span>
          </button>}
          {needsAttentionOnly && <button type="button" className="manage-filter-chip" onClick={onToggleNeedsAttention}>
            <span>Needs attention</span><span aria-hidden="true">×</span><span className="sr-only">Clear needs attention filter</span>
          </button>}
          {tagFilter !== 'all' && <button type="button" className="manage-filter-chip" onClick={() => onTagFilterChange('all')}>
            <span>Tag: {tagFilter === 'untagged' ? 'Untagged' : selectedTag?.name ?? 'Selected'}</span>
            <span aria-hidden="true">×</span><span className="sr-only">Clear tag filter</span>
          </button>}
          <button type="button" className="manage-clear-filters" onClick={clearAll}>Clear all</button>
        </div>
      )}
    </section>
  );
}
