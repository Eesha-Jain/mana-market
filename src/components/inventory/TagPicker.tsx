'use client';

import { useTags } from '@/contexts/TagsContext';
import { Plus, X } from 'lucide-react';

interface TagPickerProps {
  userItemId: string;
  readOnly?: boolean;
}

export function TagPicker({ userItemId, readOnly = false }: TagPickerProps) {
  const { tags, getTagIdsForItem, setItemTags, createTag } = useTags();
  const selectedIds = getTagIdsForItem(userItemId);
  const selected = new Set(selectedIds);
  const selectedTags = tags.filter(tag => selected.has(tag.id));
  const availableTags = tags.filter(tag => !selected.has(tag.id));

  const toggle = (tagId: string) => {
    if (readOnly) return;
    const next = selected.has(tagId)
      ? selectedIds.filter(id => id !== tagId)
      : [...selectedIds, tagId];
    void setItemTags(userItemId, next);
  };

  const handleCreate = () => {
    if (readOnly) return;
    const name = window.prompt('New tag name');
    if (!name?.trim()) return;
    void createTag(name.trim()).then(tag => {
      void setItemTags(userItemId, [...selectedIds, tag.id]);
    });
  };

  return (
    <div className="tag-picker tag-picker--chips">
      <span className="tag-picker-label">Tags</span>
      <div className="tag-chip-row" aria-label="Item tags">
        {selectedTags.map(tag => (
          <span className="item-tag-chip" key={tag.id}>
            {tag.color ? <span className="tag-chip-dot" style={{ background: tag.color }} aria-hidden="true" /> : null}
            <span>{tag.name}</span>
            {!readOnly && <button type="button" className="item-tag-remove" onClick={() => toggle(tag.id)}
              aria-label={`Remove ${tag.name} tag`} title={`Remove ${tag.name}`}><X size={13} aria-hidden="true" /></button>}
          </span>
        ))}
        {!readOnly && (
          <details className="tag-add-menu">
            <summary aria-label="Add tag" title="Add tag"><Plus size={16} aria-hidden="true" /></summary>
            <div className="tag-add-popover">
              {availableTags.length ? availableTags.map(tag => (
                <button type="button" className="tag-add-option" key={tag.id} onClick={() => toggle(tag.id)}>
                  {tag.color ? <span className="tag-chip-dot" style={{ background: tag.color }} aria-hidden="true" /> : null}
                  {tag.name}
                </button>
              )) : <span className="tag-add-empty">All tags added</span>}
              <button type="button" className="tag-add-create" onClick={handleCreate}>Create tag…</button>
            </div>
          </details>
        )}
        {!selectedTags.length && readOnly && <span className="text-muted-sm">No tags</span>}
      </div>
    </div>
  );
}
