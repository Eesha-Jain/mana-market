import 'server-only';

import type { AmazonProductData } from '@/lib/search/amazonClient';

interface SealedProductRow {
  name: string;
  category?: string;
  subtype?: string;
  setCode?: string;
}

let productsPromise: Promise<SealedProductRow[]> | null = null;
let productsLoadedAt = 0;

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

/** MTGJSON's compact sealed-product export is cached by Next for one day. */
export async function getMtgJsonSealedProducts(): Promise<AmazonProductData[]> {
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
  return rows.map(row => ({
    asin: null,
    title: row.name,
    description: [row.setCode, row.category, row.subtype].filter(Boolean).join(' · '),
    imageUrls: [],
    retailPrice: null,
    catalogSource: 'mtgjson',
  }));
}
