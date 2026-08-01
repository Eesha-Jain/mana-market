'use server';

import type { ItemTag } from '@/types';
import { withAuthenticatedClient } from '@/lib/auth/server';
import * as itemTagsDb from '@/lib/db/itemTags';

export async function fetchTagsAction(accessToken: string): Promise<ItemTag[]> {
  return withAuthenticatedClient(accessToken, (supabase, userId) =>
    itemTagsDb.fetchTags(supabase, userId),
  );
}

export async function createTagAction(
  accessToken: string,
  name: string,
  color?: string | null,
): Promise<ItemTag> {
  return withAuthenticatedClient(accessToken, (supabase, userId) =>
    itemTagsDb.createTag(supabase, userId, name, color),
  );
}

export async function renameTagAction(
  accessToken: string,
  tagId: string,
  name: string,
): Promise<ItemTag> {
  return withAuthenticatedClient(accessToken, (supabase, userId) =>
    itemTagsDb.renameTag(supabase, userId, tagId, name),
  );
}

export async function deleteTagAction(accessToken: string, tagId: string): Promise<void> {
  await withAuthenticatedClient(accessToken, (supabase, userId) =>
    itemTagsDb.deleteTag(supabase, userId, tagId),
  );
}

export async function fetchTagIdsByUserItemIdsAction(
  accessToken: string,
  userItemIds: string[],
): Promise<Record<string, string[]>> {
  return withAuthenticatedClient(accessToken, async (supabase) => {
    const map = await itemTagsDb.fetchTagIdsByUserItemIds(supabase, userItemIds);
    return Object.fromEntries(map);
  });
}

export async function setItemTagsAction(
  accessToken: string,
  userItemId: string,
  tagIds: string[],
): Promise<void> {
  await withAuthenticatedClient(accessToken, (supabase) =>
    itemTagsDb.setItemTags(supabase, userItemId, tagIds),
  );
}

export async function addTagToItemsAction(
  accessToken: string,
  userItemIds: string[],
  tagId: string,
): Promise<void> {
  await withAuthenticatedClient(accessToken, (supabase) =>
    itemTagsDb.addTagToItems(supabase, userItemIds, tagId),
  );
}
