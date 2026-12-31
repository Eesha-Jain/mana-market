'use client';

import { useState } from 'react';
import type { UserItemWithCatalog } from '@/types';
import type { QuickItemUpdates } from './inventoryPresentation';

export function InlineInventoryValue({ item, field, onUpdate }: {
  item: UserItemWithCatalog;
  field: 'price' | 'quantity';
  onUpdate: (item: UserItemWithCatalog, updates: QuickItemUpdates) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const label = field === 'price' ? 'price' : 'quantity';
  const save = async () => {
    const number = Number(value);
    if (!value.trim() || !Number.isFinite(number) || (field === 'price' ? number <= 0 : !Number.isInteger(number) || number < 1 || number > 999)) {
      setError(field === 'price' ? 'Enter a price above zero.' : 'Enter a whole number from 1 to 999.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onUpdate(item, field === 'price' ? { price: number, pricingMode: 'manual' } : { quantity: number });
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the change.');
    } finally { setBusy(false); }
  };
  if (!editing) return <button type="button" className="inline-value-button"
    aria-label={`Edit ${label} for ${item.referenceId}`}
    onClick={() => { setValue(String(item[field])); setError(''); setEditing(true); }}>
    {field === 'price' ? `$${item.price.toFixed(2)}` : item.quantity}
  </button>;
  return (
    <form className="inline-inventory-form" onSubmit={e => { e.preventDefault(); void save(); }}>
      <input autoFocus aria-label={`Edit ${label}`} type="number" min={field === 'price' ? 0.01 : 1}
        max={field === 'quantity' ? 999 : undefined} step={field === 'price' ? 0.01 : 1}
        value={value} onChange={e => setValue(e.target.value)} disabled={busy}
        onKeyDown={e => { if (e.key === 'Escape' && !busy) { e.preventDefault(); setEditing(false); } }} />
      <button type="submit" className="btn-link btn-sm" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      <button type="button" className="btn-link btn-sm" disabled={busy} onClick={() => setEditing(false)}>Cancel</button>
      {error && <span role="alert">{error}</span>}
    </form>
  );
}
