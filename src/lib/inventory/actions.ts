'use server';

import type {
  CatalogSnapshot,
  ExternalMarketplacePlatform,
  LookupJob,
  LookupQueueSnapshot,
  LookupJobStatus,
  UserItem,
  UserItemWithCatalog,
  WorkflowStatus,
} from '@/types';
import { withAuthenticatedClient } from '@/lib/auth/server';
import * as catalogDb from '@/lib/db/catalog';
import * as userItemsDb from '@/lib/db/userItems';
import * as connectionsDb from '@/lib/db/marketplaceConnections';
import type { ItemSource } from '@/types';
import { serverEnv } from '@/lib/env/server';

export async function fetchInventoryAction(
  accessToken: string,
  workflowStatus?: WorkflowStatus,
): Promise<UserItemWithCatalog[]> {
  return withAuthenticatedClient(accessToken, (supabase, userId) =>
    userItemsDb.fetchUserItems(supabase, userId, workflowStatus),
  );
}

function rowToLookupJob(row: Record<string, unknown>): LookupJob {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    userItemId: String(row.user_item_id),
    status: row.status as LookupJobStatus,
    priority: Number(row.priority ?? 0),
    requestedAt: String(row.requested_at),
    startedAt: (row.started_at as string | null) ?? null,
    finishedAt: (row.finished_at as string | null) ?? null,
    nextAttemptAt: String(row.next_attempt_at),
    attemptCount: Number(row.attempt_count ?? 0),
    leaseToken: (row.lease_token as string | null) ?? null,
    querySnapshot: String(row.query_snapshot ?? ''),
    upcSnapshot: (row.upc_snapshot as string | null) ?? null,
    skuSnapshot: (row.sku_snapshot as string | null) ?? null,
    forceRefresh: row.force_refresh === true,
    result: row.result ?? null,
    lastError: row.last_error ?? null,
  };
}

export async function listLookupJobsAction(
  accessToken: string,
  limit = 8,
): Promise<LookupQueueSnapshot> {
  return withAuthenticatedClient(accessToken, async (supabase, userId) => {
    const boundedLimit = Math.max(1, Math.min(limit, 20));
    const [queuedResult, recentResult, stateResult] = await Promise.all([
      supabase.from('lookup_jobs').select('*').eq('status', 'queued')
        .order('priority', { ascending: false }).order('requested_at', { ascending: true }).limit(boundedLimit),
      supabase.from('lookup_jobs').select('*')
        .in('status', ['found', 'ambiguous', 'not_found', 'unavailable'])
        .order('finished_at', { ascending: false }).limit(5),
      supabase.from('lookup_worker_state').select('paused').eq('user_id', userId).maybeSingle(),
    ]);
    for (const result of [queuedResult, recentResult, stateResult]) {
      if (result.error) throw result.error;
    }
    return {
      queued: (queuedResult.data ?? []).map(row => rowToLookupJob(row as Record<string, unknown>)),
      recent: (recentResult.data ?? []).map(row => rowToLookupJob(row as Record<string, unknown>)),
      paused: stateResult.data?.paused === true,
    };
  });
}

export async function setLookupQueuePausedAction(accessToken: string, paused: boolean): Promise<void> {
  return withAuthenticatedClient(accessToken, async supabase => {
    const { error } = await supabase.rpc('set_lookup_queue_paused', { p_paused: paused });
    if (error) throw error;
  });
}

export async function cancelLookupJobsForItemAction(accessToken: string, itemId: string): Promise<void> {
  return withAuthenticatedClient(accessToken, async supabase => {
    const { error } = await supabase.rpc('cancel_lookup_jobs_for_item', {
      p_user_item_id: itemId,
      p_reason: 'superseded by a user-selected match',
    });
    if (error) throw error;
  });
}

export async function enqueueLookupJobsAction(
  accessToken: string,
  itemIds: string[],
  options: { force?: boolean; prioritize?: boolean; queryByItem?: Record<string, string> } = {},
): Promise<LookupJob[]> {
  const ids = [...new Set(itemIds)].filter(Boolean);
  if (!ids.length) return [];
  return withAuthenticatedClient(accessToken, async supabase => {
    const { data, error } = await supabase.rpc('enqueue_lookup_jobs', {
      p_user_item_ids: ids,
      p_force: options.force ?? false,
      p_priority: options.prioritize ? 1 : 0,
      p_query_overrides: options.queryByItem ?? {},
    });
    if (error) throw error;
    return (data ?? []).map((row: Record<string, unknown>) => rowToLookupJob(row));
  });
}

export async function claimNextLookupJobAction(accessToken: string): Promise<LookupJob | null> {
  return withAuthenticatedClient(accessToken, async supabase => {
    const { data, error } = await supabase.rpc('claim_next_lookup_job', {
      p_lease_seconds: 120,
      p_upc_cooldown_ms: serverEnv('UPCITEMDB_API_KEY') ? 2_000 : 10_000,
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    return row ? rowToLookupJob(row as Record<string, unknown>) : null;
  });
}

export async function finishLookupJobAction(
  accessToken: string,
  input: {
    jobId: string;
    userItemId: string;
    leaseToken: string;
    status: Extract<LookupJobStatus, 'found' | 'ambiguous' | 'not_found' | 'unavailable'>;
    result?: unknown;
    catalog?: {
      upc?: string | null;
      asin?: string | null;
      title: string;
      description: string;
      defaultCategory?: string | null;
      catalogSnapshot: CatalogSnapshot;
    } | null;
    error?: unknown;
    providerTimings?: Record<string, number>;
    providerCooldownMs?: number;
  },
): Promise<{ applied: boolean; item: UserItemWithCatalog | null }> {
  return withAuthenticatedClient(accessToken, async (supabase, userId) => {
    const { data, error } = await supabase.rpc('finish_lookup_job', {
      p_job_id: input.jobId,
      p_lease_token: input.leaseToken,
      p_status: input.status,
      p_result: input.result ?? null,
      p_catalog: input.catalog ?? null,
      p_error: input.error ?? null,
      p_provider_timings: input.providerTimings ?? {},
      p_provider_cooldown_ms: input.providerCooldownMs ?? 0,
    });
    if (error) throw error;
    const applied = data === true;
    if (!applied) return { applied: false, item: null };
    const item = await userItemsDb.fetchUserItem(supabase, userId, input.userItemId);
    return { applied: true, item };
  });
}

export async function fetchUserItemAction(
  accessToken: string,
  id: string,
): Promise<UserItemWithCatalog | null> {
  return withAuthenticatedClient(accessToken, (supabase, userId) =>
    userItemsDb.fetchUserItem(supabase, userId, id),
  );
}

export async function createUserItemAction(
  accessToken: string,
  input: {
    query: string;
    source: ItemSource;
    overrides?: Partial<UserItem>;
    catalog?: {
      upc?: string | null;
      asin?: string | null;
      title: string;
      description: string;
      defaultCategory?: string | null;
      catalogSnapshot: CatalogSnapshot;
    };
  },
): Promise<UserItemWithCatalog> {
  return withAuthenticatedClient(accessToken, async (supabase, userId) => {
    let itemId: string | null = input.overrides?.itemId ?? null;

    if (input.catalog) {
      const catalogItem = await catalogDb.upsertCatalogItem(supabase, input.catalog);
      itemId = catalogItem.id;
    } else if (input.overrides?.originalUpc) {
      const existing = await catalogDb.findCatalogItemByUpc(supabase, input.overrides.originalUpc);
      if (existing) itemId = existing.id;
    }

    const item = userItemsDb.createDefaultUserItem(userId, input.query, input.source, {
      ...input.overrides,
      itemId,
    });

    await userItemsDb.insertUserItem(supabase, item, userId);
    const saved = await userItemsDb.fetchUserItem(supabase, userId, item.id);
    if (!saved) throw new Error('Failed to load saved item');
    return saved;
  });
}

export async function updateUserItemAction(
  accessToken: string,
  item: UserItem,
): Promise<void> {
  await withAuthenticatedClient(accessToken, (supabase, userId) =>
    userItemsDb.updateUserItem(supabase, item, userId),
  );
}

export async function deleteUserItemAction(
  accessToken: string,
  id: string,
): Promise<void> {
  await withAuthenticatedClient(accessToken, (supabase, userId) =>
    userItemsDb.deleteUserItem(supabase, id, userId),
  );
}

export async function deleteSoldUserItemsAction(accessToken: string): Promise<number> {
  return withAuthenticatedClient(accessToken, async (supabase, userId) => {
    const sold = await userItemsDb.fetchUserItems(supabase, userId, 'sold');
    for (const item of sold) {
      await userItemsDb.deleteUserItem(supabase, item.id, userId);
    }
    return sold.length;
  });
}

export async function upsertCatalogForUserItemAction(
  accessToken: string,
  userItemId: string,
  catalogInput: {
    upc?: string | null;
    asin?: string | null;
    title: string;
    description: string;
    defaultCategory?: string | null;
    catalogSnapshot: CatalogSnapshot;
  },
): Promise<UserItemWithCatalog> {
  return withAuthenticatedClient(accessToken, async (supabase, userId) => {
    const catalogItem = await catalogDb.upsertCatalogItem(supabase, catalogInput);
    const userItem = await userItemsDb.fetchUserItem(supabase, userId, userItemId);
    if (!userItem) throw new Error('Item not found');

    const updated: UserItem = {
      ...userItem,
      itemId: catalogItem.id,
      lookupStatus: 'found',
      updatedAt: new Date().toISOString(),
    };
    await userItemsDb.updateUserItem(supabase, updated, userId);
    const saved = await userItemsDb.fetchUserItem(supabase, userId, userItemId);
    if (!saved) throw new Error('Failed to reload item');
    return saved;
  });
}

export async function fetchMarketplaceConnectionsAction(accessToken: string) {
  return withAuthenticatedClient(accessToken, (supabase, userId) =>
    connectionsDb.fetchConnections(supabase, userId),
  );
}

export async function disconnectMarketplaceAction(
  accessToken: string,
  platform: ExternalMarketplacePlatform,
): Promise<void> {
  await withAuthenticatedClient(accessToken, (supabase, userId) =>
    connectionsDb.deleteConnection(supabase, userId, platform),
  );
}
