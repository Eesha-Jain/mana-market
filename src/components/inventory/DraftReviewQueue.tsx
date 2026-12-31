'use client';

import { useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Clock3, Pencil, Undo2 } from 'lucide-react';
import { ITEM_CONDITIONS, LOOKUP_STATUS, type ItemCondition, type UserItemWithCatalog } from '@/types';
import { catalogToProduct, getItemImageUrl, getItemTitle } from '@/utils/items';
import { ListingPriceComparison } from './ListingPriceComparison';
import { useAuth } from '@/contexts/AuthContext';

type ReviewUpdates = Pick<UserItemWithCatalog, 'price' | 'condition' | 'quantity' | 'pricingMode'>;

interface DraftReviewQueueProps {
  items: UserItemWithCatalog[];
  onEdit: (item: UserItemWithCatalog) => void;
  onAccept: (item: UserItemWithCatalog, updates: ReviewUpdates) => Promise<void>;
  onSaveDraft: (item: UserItemWithCatalog, updates: ReviewUpdates) => Promise<UserItemWithCatalog>;
  onUndoAccept: (item: UserItemWithCatalog) => Promise<void>;
  onExit: () => void;
  scope: string;
}

export function DraftReviewQueue({ items, onEdit, onAccept, onSaveDraft, onUndoAccept, onExit, scope }: DraftReviewQueueProps) {
  const { user } = useAuth();
  const storageKey = user ? 'mana-market:review:' + user.id + ':' + scope : null;
  const [order, setOrder] = useState(() => items.map(item => item.id));
  const [deferred, setDeferred] = useState<Set<string>>(() => new Set());
  const [completed, setCompleted] = useState<Set<string>>(() => new Set());
  const [lastAction, setLastAction] = useState<{ item: UserItemWithCatalog; kind: 'later' | 'accept' } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [restoredKey, setRestoredKey] = useState<string | null>(null);
  useEffect(() => {
    if (!storageKey) return;
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null') as {
        order?: string[]; deferred?: string[]; completed?: string[];
      } | null;
      if (saved && Array.isArray(saved.order)) {
        const known = new Set(saved.order);
        setOrder([...saved.order, ...items.filter(item => !known.has(item.id)).map(item => item.id)]);
        setDeferred(new Set(Array.isArray(saved.deferred) ? saved.deferred : []));
        setCompleted(new Set(Array.isArray(saved.completed) ? saved.completed : []));
      }
    } catch { /* Storage can be unavailable. */ }
    setRestoredKey(storageKey);
    // Restore once when the account becomes available.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);
  useEffect(() => {
    if (!storageKey || restoredKey !== storageKey) return;
    try {
      if (!deferred.size && !items.some(item => order.includes(item.id) && !completed.has(item.id))) {
        localStorage.removeItem(storageKey);
      } else {
        localStorage.setItem(storageKey, JSON.stringify({ order, deferred: [...deferred], completed: [...completed] }));
      }
    } catch { /* Review still works without persistence. */ }
  }, [storageKey, restoredKey, order, deferred, completed, items]);
  const byId = useMemo(() => new Map(items.map(item => [item.id, item])), [items]);
  const remaining = order.filter(id => byId.has(id) && !deferred.has(id) && !completed.has(id));
  const current = byId.get(remaining[0] ?? '');

  const defer = async (updates?: ReviewUpdates) => {
    if (!current || busy) return;
    if (updates && (updates.price !== current.price || updates.condition !== current.condition || updates.quantity !== current.quantity)) {
      setBusy(true);
      try { await onSaveDraft(current, updates); }
      catch (err) { setError(err instanceof Error ? err.message : 'Could not save this draft.'); return; }
      finally { setBusy(false); }
    }
    setDeferred(prev => new Set(prev).add(current.id));
    setLastAction({ item: current, kind: 'later' });
    setError('');
  };
  const accept = async (updates: ReviewUpdates) => {
    if (!current || busy) return;
    setBusy(true);
    setError('');
    try {
      await onAccept(current, updates);
      setCompleted(prev => new Set(prev).add(current.id));
      setLastAction({ item: current, kind: 'accept' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this listing.');
    } finally { setBusy(false); }
  };
  const edit = async (updates: ReviewUpdates) => {
    if (!current || busy) return;
    setBusy(true);
    setError('');
    try { onEdit(await onSaveDraft(current, updates)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not save this draft.'); }
    finally { setBusy(false); }
  };
  const undo = async () => {
    if (!lastAction || busy) return;
    setBusy(true);
    setError('');
    try {
      if (lastAction.kind === 'accept') {
        await onUndoAccept(lastAction.item);
        setCompleted(prev => { const next = new Set(prev); next.delete(lastAction.item.id); return next; });
      } else {
        setDeferred(prev => { const next = new Set(prev); next.delete(lastAction.item.id); return next; });
      }
      setLastAction(null);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not undo this action.'); }
    finally { setBusy(false); }
  };

  return (
    <section className="draft-review organic-panel" aria-label="Draft review queue"
      onKeyDown={event => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || busy) return;
        const target = event.target as HTMLElement;
        if (target.closest('input, textarea, select, button, a, summary, [contenteditable]')) return;
        if (event.shiftKey && event.key === 'ArrowLeft') { event.preventDefault(); void defer(); }
      }}>
      <header className="draft-review-head">
        <div><span className="draft-review-eyebrow">Draft review</span><h2>Review listings</h2></div>
        <span className="draft-review-position">{completed.size} reviewed · {remaining.length} remaining · {deferred.size} later</span>
        <button type="button" className="btn-ghost btn-sm" onClick={onExit} disabled={busy}>Exit review</button>
      </header>
      <progress className="review-progress" value={completed.size} max={Math.max(order.length, 1)} aria-label="Listings reviewed" />
      {error && <p role="alert" className="draft-review-hint">{error}</p>}
      {current ? (
        <ReviewCard key={current.id} item={current} busy={busy} onAccept={accept} onEdit={edit} onLater={defer} />
      ) : (
        <div className="draft-review-empty">
          <BadgeCheck size={28} aria-hidden="true" />
          <h3>{deferred.size ? 'Review paused' : 'Review complete'}</h3>
          <p>{deferred.size ? 'Deferred items remain in Drafts.' : 'No more items in this review.'}</p>
          {deferred.size > 0 && <button type="button" className="btn-secondary" onClick={() => setDeferred(new Set())}>Review deferred items</button>}
        </div>
      )}
      {lastAction && <div className="draft-review-undo" role="status">
        <span>{lastAction.kind === 'later' ? 'Saved for later.' : 'Marked Reviewed.'}</span>
        <button type="button" className="btn-link" disabled={busy} onClick={() => void undo()}><Undo2 size={14} /> Undo</button>
      </div>}
    </section>
  );
}

function ReviewCard({ item, busy, onAccept, onEdit, onLater }: {
  item: UserItemWithCatalog;
  busy: boolean;
  onAccept: (updates: ReviewUpdates) => Promise<void>;
  onEdit: (updates: ReviewUpdates) => Promise<void>;
  onLater: (updates: ReviewUpdates) => Promise<void>;
}) {
  const [price, setPrice] = useState(item.price > 0 ? String(item.price) : '');
  const [condition, setCondition] = useState<ItemCondition | null>(item.condition);
  const [quantity, setQuantity] = useState(String(item.quantity));
  const product = useMemo(() => catalogToProduct(item.catalog, item), [item]);
  const image = getItemImageUrl(item);
  const numericPrice = Number(price);
  const numericQuantity = Number(quantity);
  const valid = item.lookupStatus !== LOOKUP_STATUS.Ambiguous && Number.isFinite(numericPrice) && numericPrice > 0 && !!condition &&
    Number.isInteger(numericQuantity) && numericQuantity >= 1 && numericQuantity <= 999;
  const updates: ReviewUpdates = {
    price: numericPrice,
    condition,
    quantity: numericQuantity,
    pricingMode: numericPrice === item.price ? item.pricingMode : 'manual',
  };
  return (
    <>
      <article className="draft-review-card">
        {image ? <img className="draft-review-image" src={image} alt="" /> : <div className="draft-review-image draft-review-image--empty">No image</div>}
        <div className="draft-review-card-body">
          <div className="draft-review-title-row"><h3>{getItemTitle(item)}</h3>
            <button type="button" className="btn-ghost btn-sm" disabled={busy || !Number.isFinite(numericPrice) || !Number.isInteger(numericQuantity) || numericQuantity < 1 || numericQuantity > 999}
              onClick={() => void onEdit(updates)}><Pencil size={15} aria-hidden="true" /> Edit details</button>
          </div>
          <ListingPriceComparison product={product} price={numericPrice || null} onUsePrice={p => setPrice(String(p))} />
          {!product && <p className="draft-review-hint">No confirmed catalog match. Check the listing details before reviewing.</p>}
          {item.lookupStatus === LOOKUP_STATUS.Ambiguous && <p className="draft-review-hint">Choose a match in Edit details before reviewing.</p>}
          <div className="review-quick-fields">
            <label className="detail-field"><span>Your price ($)</span><input className="detail-input" type="number" min="0.01" step="0.01" value={price} onChange={e => setPrice(e.target.value)} /></label>
            <label className="detail-field"><span>Condition</span><select className="detail-input" value={condition ?? ''} onChange={e => setCondition((e.target.value || null) as ItemCondition | null)}>
              <option value="">Select condition</option>
              {ITEM_CONDITIONS.map(c => <option key={c.id} value={c.label}>{c.label}</option>)}
            </select></label>
            <label className="detail-field"><span>Quantity</span><input className="detail-input" type="number" min="1" max="999" value={quantity} onChange={e => setQuantity(e.target.value)} /></label>
          </div>
          {!valid && <p className="draft-review-hint">Set a price, condition and valid quantity to review.</p>}
        </div>
      </article>
      <footer className="draft-review-actions">
        <button type="button" className="btn-secondary" disabled={busy || !Number.isFinite(numericPrice) || numericPrice < 0 || !Number.isInteger(numericQuantity) || numericQuantity < 1 || numericQuantity > 999} onClick={() => void onLater(updates)}><Clock3 size={17} aria-hidden="true" /> Later</button>
        <button type="button" className="btn-primary" disabled={busy || !valid} onClick={() => void onAccept(updates)}>
          <BadgeCheck size={17} aria-hidden="true" /> {busy ? 'Saving…' : 'Review & next'}
        </button>
      </footer>
    </>
  );
}
