'use client';

import { useEffect, useRef, useState } from 'react';
import { useInventory } from '@/contexts/InventoryContext';
import type { UserItemWithCatalog } from '@/types';
import { LOOKUP_STATUS } from '@/types';
import { useToast } from '@/contexts/ToastContext';
import { searchProduct } from '@/utils/search';
import { resolveSearchParams } from '@/utils/search';
import { findNextLookupCandidate, hasCatalogBarcodeMatch } from '@/utils/items';
import { productToCatalogSnapshot } from '@/utils/items';
import { getAccessToken } from '@/lib/supabase/client';
import { upsertCatalogForUserItemAction } from '@/lib/inventory/actions';

export function SearchProcessor() {
  const {
    items,
    updateItem,
    lookupRetryIds,
    lookupPriorityIds,
    clearLookupRetry,
    clearLookupPriority,
    getItemSnapshot,
  } = useInventory();
  const toast = useToast();
  const busy = useRef(false);
  const staleSearchRecoveryDone = useRef(false);
  const nextCooldownMs = useRef(150);
  const lastUnavailableToastRef = useRef<string | null>(null);
  const [workerTick, setWorkerTick] = useState(0);

  useEffect(() => {
    if (!items.length) {
      staleSearchRecoveryDone.current = false;
      return;
    }

    // A browser close/reload can leave persisted rows marked "searching" even
    // though no worker is alive anymore. Recover those once on inventory load.
    if (!staleSearchRecoveryDone.current && items.length > 0) {
      staleSearchRecoveryDone.current = true;
      const staleItems = items.filter(item => item.lookupStatus === LOOKUP_STATUS.Searching);
      if (staleItems.length) {
        for (const item of staleItems) {
          updateItem(item.id, { lookupStatus: LOOKUP_STATUS.Idle });
        }
        return;
      }
    }

    const cachedMatch = items.find(
      item =>
        item.lookupStatus === LOOKUP_STATUS.Idle &&
        !lookupRetryIds.has(item.id) &&
        hasCatalogBarcodeMatch(item),
    );
    if (cachedMatch) {
      updateItem(cachedMatch.id, { lookupStatus: LOOKUP_STATUS.Found });
      return;
    }

    const next = findNextLookupCandidate(items, lookupRetryIds, lookupPriorityIds);
    if (!next || busy.current) return;

    const isRetry = lookupRetryIds.has(next.id);
    busy.current = true;
    clearLookupPriority(next.id);
    nextCooldownMs.current = next.originalUpc ? 10_000 : 150;
    updateItem(next.id, { lookupStatus: LOOKUP_STATUS.Searching });

    processItem(next.id, next.query, next.originalUpc, next.originalSku, next.catalog)
      .catch(error => {
        const current = getItemSnapshot(next.id);
        if (current?.lookupStatus === LOOKUP_STATUS.Searching) {
          const reason = error instanceof Error ? error.message : 'Lookup failed unexpectedly.';
          updateItem(next.id, { lookupStatus: LOOKUP_STATUS.Unavailable });
          toast.error(`Lookup failed for "${next.query}": ${reason}`);
        }
      })
      .finally(() => {
        // Clear the marker regardless of outcome so a failing item cannot loop.
        if (isRetry) clearLookupRetry(next.id);
        // An edited query or a modal finishing first can cancel this worker's
        // claim; never leave a row looking active after this request exits.
        if (getItemSnapshot(next.id)?.lookupStatus === LOOKUP_STATUS.Searching) {
          updateItem(next.id, { lookupStatus: LOOKUP_STATUS.Idle });
        }
        // UPC Item DB's public tier recommends one lookup every 10 seconds.
        const cooldownMs = nextCooldownMs.current;
        setTimeout(() => {
          busy.current = false;
          setWorkerTick(tick => tick + 1);
        }, cooldownMs);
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
      }).catch(() => ({
        type: 'unavailable' as const,
        reason: 'network error',
        providerCooldownMs: nextCooldownMs.current,
      }));
      if ('providerCooldownMs' in result) {
        nextCooldownMs.current = result.providerCooldownMs ?? nextCooldownMs.current;
      }

      // Manual Look up may have finished while we were in flight — don't clobber it.
      const current = getItemSnapshot(id);
      if (!current || current.lookupStatus !== LOOKUP_STATUS.Searching) {
        return;
      }
      // Query was edited for a manual look up that is still claiming Searching.
      if (current.query !== query) {
        return;
      }

      if (result.type === 'found') {
        const token = await getAccessToken();
        if (token) {
          try {
            // Re-check after the await — modal may have won the race.
            const stillOurs = getItemSnapshot(id);
            if (
              !stillOurs ||
              stillOurs.lookupStatus !== LOOKUP_STATUS.Searching ||
              stillOurs.query !== query
            ) {
              return;
            }
            const saved = await upsertCatalogForUserItemAction(token, id, {
              upc: result.product.upc ?? upc ?? null,
              asin: result.product.asin ?? null,
              title: result.product.title,
              description: result.product.description,
              catalogSnapshot: productToCatalogSnapshot(result.product),
            });
            const afterSave = getItemSnapshot(id);
            if (
              !afterSave ||
              afterSave.lookupStatus !== LOOKUP_STATUS.Searching ||
              afterSave.query !== query
            ) {
              return;
            }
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
        const stillOurs = getItemSnapshot(id);
        if (
          !stillOurs ||
          stillOurs.lookupStatus !== LOOKUP_STATUS.Searching ||
          stillOurs.query !== query
        ) {
          return;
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
          updateItem(id, { lookupStatus: LOOKUP_STATUS.Unavailable });
          return;
        }
        updateItem(id, { lookupStatus: LOOKUP_STATUS.NotFound });
      }
    }
  }, [
    items,
    lookupRetryIds,
    lookupPriorityIds,
    updateItem,
    clearLookupRetry,
    clearLookupPriority,
    getItemSnapshot,
    toast,
    workerTick,
  ]);

  return null;
}
