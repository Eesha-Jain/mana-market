'use client';

import { useTags } from '@/contexts/TagsContext';

interface TagPickerProps {
  userItemId: string;
  readOnly?: boolean;
}

export function TagPicker({ userItemId, readOnly = false }: TagPickerProps) {
  const { tags, getTagIdsForItem, setItemTags, createTag } = useTags();
  const selected = new Set(getTagIdsForItem(userItemId));

  const toggle = (tagId: string) => {
    if (readOnly) return;
    const next = selected.has(tagId)
      ? [...selected].filter(id => id !== tagId)
      : [...selected, tagId];
    void setItemTags(userItemId, next);
  };

  const handleCreate = () => {
    if (readOnly) return;
    const name = window.prompt('New tag name');
    if (!name?.trim()) return;
    void createTag(name.trim()).then(tag => {
      void setItemTags(userItemId, [...selected, tag.id]);
    });
  };

  if (!tags.length && readOnly) {
    return (
      <div className="tag-picker">
        <span className="tag-picker-label">Tags</span>
        <p className="text-muted-sm">No tags</p>
      </div>
    );
  }

  return (
    <div className="tag-picker">
      <div className="tag-picker-header">
        <span className="tag-picker-label">Tags</span>
        {!readOnly ? (
          <button type="button" className="btn-link btn-sm" onClick={handleCreate}>
            New tag
          </button>
        ) : null}
      </div>
      {tags.length === 0 ? (
        <p className="text-muted-sm">No tags yet — create one to organize inventory.</p>
      ) : (
        <ul className="tag-picker-list">
          {tags.map(tag => (
            <li key={tag.id}>
              <label className="tag-picker-option">
                <input
                  type="checkbox"
                  checked={selected.has(tag.id)}
                  onChange={() => toggle(tag.id)}
                  disabled={readOnly}
                />
                {tag.color ? (
                  <span
                    className="tag-chip-dot"
                    style={{ background: tag.color }}
                    aria-hidden
                  />
                ) : null}
                <span>{tag.name}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
