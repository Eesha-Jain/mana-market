import 'server-only';

import type { AmazonProductData } from '@/lib/search/amazonClient';
import { rankCandidates } from '@/lib/search/matchScore';

interface SealedProductRow {
  name: string;
  category?: string;
  subtype?: string;
  setCode?: string;
}

let productsPromise: Promise<SealedProductRow[]> | null = null;
let productsLoadedAt = 0;
let mappedRows: SealedProductRow[] | null = null;
let mappedProducts: AmazonProductData[] = [];
let tokenIndex = new Map<string, Set<number>>();

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let values: string[] = [];
  let value = '';
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]!;
    if (char === '"') {
      if (quoted && text[i + 1] === '"') {
        value += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === ',' && !quoted) {
      values.push(value);
      value = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      values.push(value);
      if (values.some(field => field.length)) rows.push(values);
      values = [];
      value = '';
    } else {
      value += char;
    }
  }
  values.push(value);
  if (values.some(field => field.length)) rows.push(values);
  return rows;
}

async function fetchSealedProducts(): Promise<SealedProductRow[]> {
  const response = await fetch('https://mtgjson.com/api/v5/csv/sealedProducts.csv', {
    next: { revalidate: 86_400 },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`MTGJSON returned HTTP ${response.status}`);

  const text = await response.text();
  const csvRows = parseCsv(text);
  const headers = csvRows.shift() || [];
  const nameIndex = headers.indexOf('name');
  if (nameIndex < 0) throw new Error('MTGJSON sealed-product export has no name column');

  const column = (name: string) => headers.indexOf(name);
  const products: SealedProductRow[] = [];
  for (const values of csvRows) {
    const name = values[nameIndex]?.trim();
    if (!name) continue;
    products.push({
      name,
      category: values[column('category')] || undefined,
      subtype: values[column('subtype')] || undefined,
      setCode: values[column('setCode')] || undefined,
    });
  }
  return products;
}

function ensureSearchIndex(rows: SealedProductRow[]): AmazonProductData[] {
  if (mappedRows === rows) return mappedProducts;
  mappedRows = rows;
  mappedProducts = rows.map(row => ({
    asin: null,
    title: row.name,
    description: [row.setCode, row.category, row.subtype].filter(Boolean).join(' · '),
    imageUrls: [],
    retailPrice: null,
    catalogSource: 'mtgjson',
  }));
  tokenIndex = new Map();
  mappedProducts.forEach((product, index) => {
    const tokens = new Set(product.title.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(t => t.length >= 3));
    for (const token of tokens) {
      const matches = tokenIndex.get(token) ?? new Set<number>();
      matches.add(index);
      tokenIndex.set(token, matches);
    }
  });
  return mappedProducts;
}

/** MTGJSON is fetched daily, normalized once per refresh, then searched through a token index. */
export async function getMtgJsonSealedProducts(query?: string): Promise<AmazonProductData[]> {
  if (!productsPromise || Date.now() - productsLoadedAt > 86_400_000) {
    productsPromise = fetchSealedProducts()
      .then(rows => {
        productsLoadedAt = Date.now();
        return rows;
      })
      .catch(error => {
        productsPromise = null;
        throw error;
      });
  }
  const rows = await productsPromise;
  const all = ensureSearchIndex(rows);
  const needle = query?.trim();
  if (!needle) return all;
  const tokenMatches = new Set<number>();
  for (const token of needle.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(t => t.length >= 3)) {
    for (const index of tokenIndex.get(token) ?? []) tokenMatches.add(index);
  }
  if (!tokenMatches.size) return [];
  return rankCandidates([...tokenMatches].map(index => all[index]!), needle, product => product.title)
    .filter(entry => entry.match.score >= 0.2)
    .slice(0, 40)
    .map(entry => entry.candidate);
}
