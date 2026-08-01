'use client';

import { useEffect, useRef } from 'react';
import { useInventory } from '@/contexts/InventoryContext';
import type { UserItemWithCatalog } from '@/types';
import { LOOKUP_STATUS } from '@/types';
import { useToast } from '@/contexts/ToastContext';
import { searchProduct } from '@/utils/search';
import { resolveSearchParams } from '@/utils/search';
import { findNextLookupCandidate } from '@/utils/items';
import { productToCatalogSnapshot } from '@/utils/items';
import { getAccessToken } from '@/lib/supabase/client';
import { upsertCatalogForUserItemAction } from '@/lib/inventory/actions';

export function SearchProcessor() {
  const { items, updateItem, lookupRetryIds, clearLookupRetry } = useInventory();
  const toast = useToast();
  const busy = useRef(false);
  const lastUnavailableToastRef = useRef<string | null>(null);

  useEffect(() => {
    const next = findNextLookupCandidate(items, lookupRetryIds);
    if (!next || busy.current) return;

    const isRetry = lookupRetryIds.has(next.id);
    busy.current = true;
    updateItem(next.id, { lookupStatus: LOOKUP_STATUS.Searching });

    processItem(next.id, next.query, next.originalUpc, next.originalSku, next.catalog).finally(() => {
      // Clear the marker regardless of outcome so a failing item cannot loop.
      if (isRetry) clearLookupRetry(next.id);
      setTimeout(() => {
        busy.current = false;
      }, 150);
    });

    async function processItem(
      id: string,
      query: string,
      originalUpc?: string | null,
      originalSku?: string | null,
      existingCatalog?: UserItemWithCatalog['catalog'],
    ) {
      const { query: searchQuery, upc, sku } = resolveSearchParams(query, {
        originalUpc: originalUpc ?? undefined,
        originalSku: originalSku ?? undefined,
      });

      const result = await searchProduct(searchQuery, upc, sku, {
        forceRefresh: isRetry,
      }).catch(() => ({ type: 'unavailable' as const, reason: 'network error' }));

      if (result.type === 'found') {
        const token = await getAccessToken();
        if (token) {
          try {
            const saved = await upsertCatalogForUserItemAction(token, id, {
              upc: result.product.upc ?? upc ?? null,
              asin: result.product.asin ?? null,
              title: result.product.title,
              description: result.product.description,
              catalogSnapshot: productToCatalogSnapshot(result.product),
            });
            updateItem(id, {
              lookupStatus: LOOKUP_STATUS.Found,
              catalog: saved.catalog,
              itemId: saved.itemId,
            });
            return;
          } catch {
            // fall through to local update
          }
        }
        updateItem(id, { lookupStatus: LOOKUP_STATUS.Found });
        return;
      }

      if (result.type === 'ambiguous') {
        updateItem(id, {
          lookupStatus: LOOKUP_STATUS.Ambiguous,
          catalog: existingCatalog
            ? {
                ...existingCatalog,
                catalogSnapshot: {
                  ...existingCatalog.catalogSnapshot,
                  ambiguousResults: result.results.map(productToCatalogSnapshot),
                },
              }
            : null,
        });
        return;
      }

      if (result.type === 'not_found' || result.type === 'unavailable') {
        if (result.type === 'unavailable') {
          const reason = result.reason || 'Product lookup is unavailable.';
          if (reason !== lastUnavailableToastRef.current) {
            lastUnavailableToastRef.current = reason;
            toast.error(`Lookup failed for "${query}": ${reason}`);
          }
        }
        updateItem(id, { lookupStatus: LOOKUP_STATUS.NotFound });
      }
    }
  }, [items, lookupRetryIds, updateItem, clearLookupRetry, toast]);

  return null;
}
