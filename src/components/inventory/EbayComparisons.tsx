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

function ebaySearchUrl(query: string): string {
  const params = new URLSearchParams({ _nkw: query, _sacat: '2536', LH_BIN: '1', LH_ItemCondition: '1000' });
  return `https://www.ebay.com/sch/i.html?${params}`;
}

export function EbayComparisons({ title }: { title: string }) {
  const [results, setResults] = useState<Comparison[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [diagnostic, setDiagnostic] = useState('');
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
      if (!response.ok) {
        const data = await response.json().catch(() => null) as { diagnostic?: string } | null;
        throw new Error(data?.diagnostic
          ? `eBay lookup failed: ${data.diagnostic}`
          : 'Could not load eBay comparisons. Try again.');
      }
      const data = await response.json() as {
        candidates: Comparison[];
        debug?: { rawCount: number; comparableCount: number };
      };
      setResults(data.candidates);
      setDiagnostic(data.debug
        ? `eBay returned ${data.debug.rawCount} raw listing${data.debug.rawCount === 1 ? '' : 's'}; ${data.debug.comparableCount} passed matching.`
        : '');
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
    </ul> : <p className="text-muted-sm">No comparable listings came back. {diagnostic && <span>{diagnostic} </span>}<a href={ebaySearchUrl(title)} target="_blank" rel="noopener noreferrer">Search this item on eBay ↗</a></p>)}
  </section>;
}
