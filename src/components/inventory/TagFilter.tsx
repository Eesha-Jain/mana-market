'use client';

/**
 * TagFilter — chip row for inventory filtering.
 *
 * Props:
 * - value / onChange: 'all' | 'untagged' | tagId
 * - selectedItemIds (optional): when set with onBulkAdd, shows "Tag selected" control
 * - onBulkAdd (optional): called after a tag is applied to selectedItemIds
 *
 * Wire into manage page under the toolbar, e.g.:
 *   <TagFilter value={tagFilter} onChange={setTagFilter} selectedItemIds={[...selectedIds]} />
 * Then filter items with getTagIdsForItem from useTags().
 */

import { useState, type CSSProperties } from 'react';
import { useTags } from '@/contexts/TagsContext';

export type TagFilterValue = 'all' | 'untagged' | string;

interface TagFilterProps {
  value: TagFilterValue;
  onChange: (value: TagFilterValue) => void;
  selectedItemIds?: string[];
  onBulkAdd?: (tagId: string) => void;
}

export function TagFilter({
  value,
  onChange,
  selectedItemIds = [],
  onBulkAdd,
}: TagFilterProps) {
  const { tags, createTag, addTagToSelected, isLoading } = useTags();
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [tagSearch, setTagSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const visibleTags = tags.filter(tag => tag.name.toLowerCase().includes(tagSearch.trim().toLowerCase()));

  const handleBulkAdd = async (tagId: string) => {
    if (!selectedItemIds.length || busy) return;
    setBusy(true);
    try {
      await addTagToSelected(selectedItemIds, tagId);
      onBulkAdd?.(tagId);
    } catch {
      // toast handled in context
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name || busy) return;
    setBusy(true);
    try {
      const tag = await createTag(name);
      setNewName('');
      setCreating(false);
      if (selectedItemIds.length > 0) {
        await addTagToSelected(selectedItemIds, tag.id);
        onBulkAdd?.(tag.id);
      } else {
        onChange(tag.id);
      }
    } catch {
      // toast handled in context
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tag-filter" role="group" aria-label="Filter by tag">
      {tags.length > 8 && (
        <input type="search" className="tag-filter-search" placeholder="Find a tag…" value={tagSearch}
          onChange={event => setTagSearch(event.target.value)} aria-label="Find a tag to filter by" />
      )}
      <div className="tag-filter-chips">
        <button
          type="button"
          className={`tag-chip${value === 'all' ? ' tag-chip--active' : ''}`}
          onClick={() => onChange('all')}
        >
          All
        </button>
        <button
          type="button"
          className={`tag-chip${value === 'untagged' ? ' tag-chip--active' : ''}`}
          onClick={() => onChange('untagged')}
        >
          Untagged
        </button>
        {visibleTags.map(tag => (
          <button
            key={tag.id}
            type="button"
            className={`tag-chip${value === tag.id ? ' tag-chip--active' : ''}`}
            style={
              tag.color
                ? ({ '--tag-color': tag.color } as CSSProperties)
                : undefined
            }
            onClick={() => onChange(tag.id)}
            title={tag.name}
          >
            {tag.color ? <span className="tag-chip-dot" aria-hidden /> : null}
            {tag.name}
          </button>
        ))}
        {tagSearch && visibleTags.length === 0 && <span className="text-muted-sm">No matching tags</span>}
        {!creating ? (
          <button
            type="button"
            className="tag-chip tag-chip--new"
            onClick={() => setCreating(true)}
            disabled={isLoading || busy}
          >
            + New tag
          </button>
        ) : (
          <span className="tag-filter-create">
            <input
              type="text"
              className="tag-filter-input"
              value={newName}
              onChange={e => setNewName(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') void handleCreate();
                if (e.key === 'Escape') {
                  setCreating(false);
                  setNewName('');
                }
              }}
              placeholder="Tag name"
              autoFocus
              disabled={busy}
              aria-label="New tag name"
            />
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => void handleCreate()}
              disabled={!newName.trim() || busy}
            >
              Add
            </button>
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={() => {
                setCreating(false);
                setNewName('');
              }}
              disabled={busy}
            >
              Cancel
            </button>
          </span>
        )}
      </div>

      {/* Bulk tagging also lives in Manage action rows via BulkTagSelect. */}
      {selectedItemIds.length > 0 ? (
        <div className="tag-filter-bulk">
          <label className="tag-filter-bulk-label">
            Tag selected ({selectedItemIds.length})
            <select
              className="tag-filter-bulk-select"
              defaultValue=""
              disabled={busy}
              onChange={e => {
                const tagId = e.target.value;
                if (tagId === '__new__') {
                  setCreating(true);
                  e.target.value = '';
                  return;
                }
                if (!tagId) return;
                void handleBulkAdd(tagId);
                e.target.value = '';
              }}
              aria-label="Add tag to selected items"
            >
              <option value="">Choose tag…</option>
              {tags.map(tag => (
                <option key={tag.id} value={tag.id}>
                  {tag.name}
                </option>
              ))}
              <option value="__new__">+ New tag…</option>
            </select>
          </label>
        </div>
      ) : null}
    </div>
  );
}
