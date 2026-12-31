'use client';

import { useEffect, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useInventoryActions } from '@/contexts/InventoryContext';
import { useToast } from '@/contexts/ToastContext';
import { LOOKUP_STATUS } from '@/types';
import {
  claimNextLookupJobAction,
  finishLookupJobAction,
} from '@/lib/inventory/actions';
import { getAccessToken } from '@/lib/supabase/client';
import { productToCatalogSnapshot } from '@/utils/items';
import { resolveSearchParams, searchProduct } from '@/utils/search';

const IDLE_POLL_MS = 12_000;
const DEFAULT_TEXT_COOLDOWN_MS = 150;

/** App-driven worker for durable, database-claimed lookup jobs. */
export function SearchProcessor() {
  const { user } = useAuth();
  const userId = user?.id;
  const { patchItemLocal } = useInventoryActions();
  const toast = useToast();
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cooldownUntil = useRef(0);
  const lastWorkerError = useRef<string | null>(null);
  useEffect(() => {
    if (!userId) return;
    let active = true;

    function schedule(delay: number) {
      if (!active) return;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        if (!active) return;
        if (busy.current) {
          schedule(1000);
          return;
        }
        const remaining = cooldownUntil.current - Date.now();
        if (remaining > 0) {
          schedule(remaining);
          return;
        }
        busy.current = true;
        void runNextJob();
      }, delay);
    }

    const wake = () => {
      if (document.visibilityState === 'hidden' || busy.current) return;
      schedule(Math.max(0, cooldownUntil.current - Date.now()));
    };

    // Poll even when hidden. Browsers may delay timers in background tabs.
    schedule(Math.max(0, cooldownUntil.current - Date.now()));
    window.addEventListener('lookup-queue-updated', wake);
    window.addEventListener('focus', wake);
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);

    async function runNextJob() {
      let cooldownMs = IDLE_POLL_MS;
      let claimedJob = false;
      try {
        const token = await getAccessToken();
        if (!token) return;

        const job = await claimNextLookupJobAction(token);
        if (!job) return;
        claimedJob = true;

        if (active) patchItemLocal(job.userItemId, { lookupStatus: LOOKUP_STATUS.Searching });
        const startedAt = Date.now();
        const { query, upc, sku } = resolveSearchParams(job.querySnapshot, {
          originalUpc: job.upcSnapshot ?? undefined,
          originalSku: job.skuSnapshot ?? undefined,
        });

        const result = await searchProduct(query, upc, sku, {
          forceRefresh: job.forceRefresh,
        });
        if ('providerCooldownMs' in result && typeof result.providerCooldownMs === 'number') {
          cooldownMs = result.providerCooldownMs;
        } else if (upc) {
          cooldownMs = 10_000;
        } else {
          cooldownMs = DEFAULT_TEXT_COOLDOWN_MS;
        }

        const completion = {
          jobId: job.id,
          userItemId: job.userItemId,
          leaseToken: job.leaseToken!,
          result,
          providerTimings: { ...(result.providerTimings ?? {}), totalMs: Date.now() - startedAt },
          providerCooldownMs: cooldownMs,
        };

        if (result.type === 'found') {
          const saved = await finishLookupJobAction(token, {
            ...completion,
            status: 'found',
            catalog: {
              upc: result.product.upc ?? upc ?? null,
              asin: result.product.asin ?? null,
              title: result.product.title,
              description: result.product.description,
              catalogSnapshot: productToCatalogSnapshot(result.product),
            },
          });
          if (active && saved.applied && saved.item) patchItemLocal(job.userItemId, saved.item);
          return;
        }

        if (result.type === 'ambiguous') {
          const saved = await finishLookupJobAction(token, {
            ...completion,
            status: 'ambiguous',
          });
          if (active && saved.applied && saved.item) patchItemLocal(job.userItemId, saved.item);
          return;
        }

        const status = result.type === 'not_found' ? 'not_found' : 'unavailable';
        const saved = await finishLookupJobAction(token, {
          ...completion,
          status,
          error: result.type === 'unavailable' ? { reason: result.reason } : null,
        });
        if (active && saved.applied && saved.item) patchItemLocal(job.userItemId, saved.item);
        if (active && result.type === 'unavailable' && result.reason !== lastWorkerError.current) {
          lastWorkerError.current = result.reason;
          toast.error(`Lookup failed for "${job.querySnapshot}": ${result.reason}`);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Lookup worker failed.';
        if (active && message !== lastWorkerError.current) {
          lastWorkerError.current = message;
          toast.error(message);
        }
      } finally {
        cooldownUntil.current = claimedJob ? Date.now() + cooldownMs : 0;
        busy.current = false;
        schedule(cooldownMs);
      }
    }
    return () => {
      active = false;
      window.removeEventListener('lookup-queue-updated', wake);
      window.removeEventListener('focus', wake);
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
  }, [userId, patchItemLocal, toast]);

  return null;
}
