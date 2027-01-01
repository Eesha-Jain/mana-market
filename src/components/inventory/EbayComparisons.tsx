'use client';

import { useState } from 'react';
import { getAccessToken } from '@/lib/supabase/client';
import { formatPrice } from '@/utils/productApi';

interface Comparison {
  title: string;
  imageUrls: string[];
  url?: string;
  price: number | null;
}

export function EbayComparisons({ title }: { title: string }) {
  const [results, setResults] = useState<Comparison[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const token = await getAccessToken();
      const response = await fetch('/api/search/comparisons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ query: title }),
      });
      if (!response.ok) throw new Error('Could not load eBay comparisons. Try again.');
      const data = await response.json() as { candidates: Comparison[] };
      setResults(data.candidates);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load comparisons.');
    } finally { setBusy(false); }
  };
  return <section className="ebay-comparisons">
    <div className="ebay-comparisons-header">
      <strong>eBay listings</strong>
      <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => void load()}>
        {busy ? 'Loading…' : results ? 'Refresh' : 'Load'}
      </button>
    </div>
    <p className="text-muted-sm">These are asking prices for new items. Check the product and pack size before using them.</p>
    {error && <p role="alert">{error}</p>}
    {results && (results.length ? <ul className="comparison-sources">
      {results.map((result, index) => <li key={result.url ?? index}>
        <div className="comparison-listing">
          {result.imageUrls[0] && <img src={result.imageUrls[0]} alt="" loading="lazy" />}
          <div><strong>{result.title}</strong><span>{result.price != null ? formatPrice(result.price) : 'Price unavailable'}</span></div>
        </div>
        {result.url && <a href={result.url} target="_blank" rel="noopener noreferrer">View listing ↗</a>}
      </li>)}
    </ul> : <p className="text-muted-sm">No comparisons are available right now.</p>)}
  </section>;
}
