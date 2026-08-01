'use client';

import type { CSSProperties } from 'react';
import { useTags } from '@/contexts/TagsContext';

interface ItemTagBadgesProps {
  userItemId: string;
  /** Max chips before “+N”. */
  maxVisible?: number;
  className?: string;
}

export function ItemTagBadges({
  userItemId,
  maxVisible = 3,
  className = '',
}: ItemTagBadgesProps) {
  const { tags, getTagIdsForItem } = useTags();
  const tagIds = getTagIdsForItem(userItemId);
  if (!tagIds.length) {
    return <span className={`text-muted item-tag-badges-empty${className ? ` ${className}` : ''}`}>—</span>;
  }

  const byId = new Map(tags.map(t => [t.id, t]));
  const resolved = tagIds
    .map(id => byId.get(id))
    .filter((t): t is NonNullable<typeof t> => !!t);
  const visible = resolved.slice(0, maxVisible);
  const overflow = resolved.length - visible.length;

  return (
    <span className={`item-tag-badges${className ? ` ${className}` : ''}`}>
      {visible.map(tag => (
        <span
          key={tag.id}
          className="item-tag-badge"
          style={tag.color ? ({ '--tag-color': tag.color } as CSSProperties) : undefined}
          title={tag.name}
        >
          {tag.color ? <span className="tag-chip-dot" aria-hidden /> : null}
          {tag.name}
        </span>
      ))}
      {overflow > 0 ? (
        <span className="item-tag-badge item-tag-badge--more" title={resolved.map(t => t.name).join(', ')}>
          +{overflow}
        </span>
      ) : null}
    </span>
  );
}
