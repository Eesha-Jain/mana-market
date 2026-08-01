'use client';

import { useState } from 'react';
import { useTags } from '@/contexts/TagsContext';

interface BulkTagSelectProps {
  selectedItemIds: string[];
  className?: string;
}

/** Add an existing (or newly created) tag to all currently selected inventory rows. */
export function BulkTagSelect({ selectedItemIds, className = '' }: BulkTagSelectProps) {
  const { tags, createTag, addTagToSelected } = useTags();
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');

  if (!selectedItemIds.length) return null;

  const applyTag = async (tagId: string) => {
    if (!tagId || busy) return;
    setBusy(true);
    try {
      await addTagToSelected(selectedItemIds, tagId);
    } catch {
      // toast in context
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAndApply = async () => {
    const name = newName.trim();
    if (!name || busy) return;
    setBusy(true);
    try {
      const tag = await createTag(name);
      await addTagToSelected(selectedItemIds, tag.id);
      setNewName('');
      setCreating(false);
    } catch {
      // toast in context
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`bulk-tag-select${className ? ` ${className}` : ''}`}>
      {!creating ? (
        <>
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
              void applyTag(tagId);
              e.target.value = '';
            }}
            aria-label={`Add tag to ${selectedItemIds.length} selected items`}
          >
            <option value="">
              Add tag to {selectedItemIds.length} selected…
            </option>
            {tags.map(tag => (
              <option key={tag.id} value={tag.id}>
                {tag.name}
              </option>
            ))}
            <option value="__new__">+ New tag…</option>
          </select>
        </>
      ) : (
        <span className="tag-filter-create">
          <input
            type="text"
            className="tag-filter-input"
            value={newName}
            onChange={e => setNewName(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') void handleCreateAndApply();
              if (e.key === 'Escape') {
                setCreating(false);
                setNewName('');
              }
            }}
            placeholder="New tag name"
            autoFocus
            disabled={busy}
            aria-label="New tag name for selected items"
          />
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => void handleCreateAndApply()}
            disabled={!newName.trim() || busy}
          >
            Create & tag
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
  );
}
