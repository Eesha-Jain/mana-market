'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BadgeCheck, Clock3, Pencil, Undo2 } from 'lucide-react';
import type { UserItemWithCatalog } from '@/types';
import { getItemTitle } from '@/utils/items';

interface DraftReviewQueueProps {
  items: UserItemWithCatalog[];
  onEdit: (item: UserItemWithCatalog) => void;
  onAccept: (item: UserItemWithCatalog) => void;
  onUndoAccept: (item: UserItemWithCatalog) => void;
  canAccept: (item: UserItemWithCatalog) => boolean;
}

type LastAction = { item: UserItemWithCatalog; kind: 'defer' | 'accept' };

export function DraftReviewQueue({ items, onEdit, onAccept, onUndoAccept, canAccept }: DraftReviewQueueProps) {
  const [deferredIds, setDeferredIds] = useState<Set<string>>(() => new Set());
  const [lastAction, setLastAction] = useState<LastAction | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const remaining = useMemo(() => items.filter(item => !deferredIds.has(item.id)), [items, deferredIds]);
  const current = remaining[0] ?? null;

  const defer = (item: UserItemWithCatalog) => {
    setDeferredIds(prev => new Set(prev).add(item.id));
    setLastAction({ item, kind: 'defer' });
  };

  const accept = (item: UserItemWithCatalog) => {
    if (!canAccept(item)) return;
    onAccept(item);
    setLastAction({ item, kind: 'accept' });
  };

  const undo = () => {
    if (!lastAction) return;
    if (lastAction.kind === 'defer') {
      setDeferredIds(prev => {
        const next = new Set(prev);
        next.delete(lastAction.item.id);
        return next;
      });
    } else {
      onUndoAccept(lastAction.item);
    }
    setLastAction(null);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!current || event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(target?.tagName ?? '')) return;
      if (event.shiftKey && event.key === 'ArrowRight') {
        event.preventDefault();
        accept(current);
      } else if (event.shiftKey && event.key === 'ArrowLeft') {
        event.preventDefault();
        defer(current);
      } else if (event.key === 'Backspace') {
        event.preventDefault();
        undo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!current) {
    return (
      <section className="draft-review-empty organic-panel" aria-live="polite">
        <BadgeCheck size={30} aria-hidden="true" />
        <h2>{items.length ? 'You’re caught up for now' : 'No drafts to review'}</h2>
        <p>{items.length ? `${items.length} deferred item${items.length === 1 ? '' : 's'} remain in Drafts.` : 'New drafts will appear here when they are ready.'}</p>
        {lastAction && <button type="button" className="btn-ghost" onClick={undo}><Undo2 size={16} /> Undo last action</button>}
      </section>
    );
  }

  const price = current.price > 0 ? `$${current.price.toFixed(2)}` : 'Not set';
  const fields = [
    ['Title', getItemTitle(current)],
    ['Price', price],
    ['Condition', current.condition || 'Not set'],
    ['Quantity', String(current.quantity)],
    ['SKU', current.originalSku || 'Not set'],
    ['Notes', current.notes || 'Not set'],
  ];

  return (
    <section className="draft-review organic-panel" aria-label="Draft review queue">
      <header className="draft-review-head">
        <div><span className="draft-review-eyebrow">Draft review</span><h2>{items.length - deferredIds.size} to review</h2></div>
        <span className="draft-review-position">Item {items.length - remaining.length + 1} of {items.length}</span>
      </header>
      <article
        className="draft-review-card"
        onTouchStart={event => {
          const touch = event.touches[0];
          touchStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
        }}
        onTouchEnd={event => {
          const start = touchStart.current;
          touchStart.current = null;
          const touch = event.changedTouches[0];
          if (!start || !touch) return;
          const dx = touch.clientX - start.x;
          const dy = touch.clientY - start.y;
          if (Math.abs(dx) > 72 && Math.abs(dx) > Math.abs(dy) * 1.25) dx > 0 ? accept(current) : defer(current);
        }}
      >
        {current.userImageUrl || current.photoUrl ? <img className="draft-review-image" src={current.userImageUrl || current.photoUrl || ''} alt="" /> : <div className="draft-review-image draft-review-image--empty" aria-hidden="true">No image</div>}
        <div className="draft-review-card-body">
          <div className="draft-review-title-row"><h3>{getItemTitle(current)}</h3><button type="button" className="btn-ghost btn-sm" onClick={() => onEdit(current)}><Pencil size={15} /> Edit details</button></div>
          <div className="draft-review-fields">
            {fields.map(([label, value]) => <button type="button" key={label} className="draft-review-field" onClick={() => onEdit(current)}><span>{label}</span><strong>{value}</strong><Pencil size={13} aria-hidden="true" /></button>)}
          </div>
          {!canAccept(current) && <p className="draft-review-hint" role="status">Set a confirmed price before marking this item Reviewed.</p>}
        </div>
      </article>
      <p className="draft-review-gesture-hint"><span><ArrowLeft size={14} /> Later</span><span>Swipe or use the buttons</span><span>Review <ArrowRight size={14} /></span></p>
      <footer className="draft-review-actions">
        <button type="button" className="btn-secondary" onClick={() => defer(current)}><Clock3 size={17} /> Later <kbd>Shift ←</kbd></button>
        <button type="button" className="btn-primary" onClick={() => accept(current)} disabled={!canAccept(current)}><BadgeCheck size={17} /> Review &amp; next <kbd>Shift →</kbd></button>
      </footer>
      {lastAction && <div className="draft-review-undo" role="status"><span>{lastAction.kind === 'defer' ? 'Saved for later.' : 'Marked Reviewed.'}</span><button type="button" className="btn-link" onClick={undo}><Undo2 size={14} /> Undo</button></div>}
    </section>
  );
}
