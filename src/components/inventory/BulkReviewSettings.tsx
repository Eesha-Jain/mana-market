'use client';

import { useState } from 'react';
import { ITEM_CONDITIONS, type ItemCondition, type UserItemWithCatalog } from '@/types';
import { getMarketPriceOptions, resolveItemMarketSelection } from '@/utils/pricing';

export function BulkReviewSettings({ items, onUpdate }: {
  items: UserItemWithCatalog[];
  onUpdate: (item: UserItemWithCatalog, updates: Partial<UserItemWithCatalog>) => Promise<void>;
}) {
  const [condition, setCondition] = useState('');
  const [mode, setMode] = useState<'keep' | 'manual' | 'market' | 'percent_below'>('keep');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState<string[]>([]);
  const number = Number(amount);
  const valid = (mode !== 'manual' || Number.isFinite(number) && number > 0) &&
    (mode !== 'percent_below' || Number.isFinite(number) && number >= 0 && number < 100 && !!amount.trim());
  const changes = items.flatMap(item => {
    const updates: Partial<UserItemWithCatalog> = {};
    if (condition) updates.condition = condition as ItemCondition;
    if (mode === 'manual' && valid) { updates.price = number; updates.pricingMode = 'manual'; }
    if (mode === 'market' || mode === 'percent_below') {
      const market = getMarketPriceOptions(item).length
        ? resolveItemMarketSelection(item, 'show_all', item.selectedMarketPriceSource).price : null;
      if (!market || !valid) return [];
      updates.price = Math.round(market * (1 - (mode === 'percent_below' ? number : 0) / 100) * 100) / 100;
      updates.pricingMode = mode;
      if (mode === 'percent_below') updates.percentBelow = number;
    }
    return Object.keys(updates).length ? [{ item, updates }] : [];
  });
  const apply = async () => {
    if (!valid || busy || !changes.length) return;
    setBusy(true);
    setMessage('');
    setFailed([]);
    let cursor = 0;
    const failures: string[] = [];
    const worker = async () => {
      while (cursor < changes.length) {
        const change = changes[cursor++]!;
        try { await onUpdate(change.item, change.updates); }
        catch { failures.push(change.item.referenceId); }
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, changes.length) }, worker));
    setFailed(failures);
    setMessage(`Saved ${changes.length - failures.length} of ${changes.length} listings.`);
    setBusy(false);
  };
  return <details className="editor-section">
    <summary>Set values for selected</summary>
    <div className="bulk-review-fields">
      <label className="detail-field"><span>Condition</span><select className="detail-input" value={condition} onChange={e => setCondition(e.target.value)} disabled={busy}>
        <option value="">Keep current</option>
        {ITEM_CONDITIONS.map(c => <option key={c.id} value={c.label}>{c.label}</option>)}
      </select></label>
      <label className="detail-field"><span>Pricing</span><select className="detail-input" value={mode} onChange={e => setMode(e.target.value as typeof mode)} disabled={busy}>
        <option value="keep">Keep current</option><option value="manual">Same price</option>
        <option value="market">Market price</option><option value="percent_below">Below market</option>
      </select></label>
      {(mode === 'manual' || mode === 'percent_below') && <label className="detail-field">
        <span>{mode === 'manual' ? 'Price ($)' : 'Percent below'}</span>
        <input className="detail-input" type="number" min={mode === 'manual' ? 0.01 : 0}
          max={mode === 'percent_below' ? 99 : undefined} step={mode === 'manual' ? 0.01 : 1}
          value={amount} onChange={e => setAmount(e.target.value)} disabled={busy} />
      </label>}
      <p className="text-muted-sm">{changes.length} of {items.length} selected listings will be updated.
        {changes.length > 0 && changes.length < items.length ? ' Listings without a market price are skipped.' : ''}</p>
      <button type="button" className="btn-secondary" disabled={busy || !valid || !changes.length} onClick={() => void apply()}>
        {busy ? 'Applying…' : 'Apply to ' + changes.length + ' listings'}
      </button>
      {message && <p role="status">{message}</p>}
      {failed.length > 0 && <p role="alert">Could not save {failed.join(', ')}. Retry those listings individually.</p>}
    </div>
  </details>;
}
