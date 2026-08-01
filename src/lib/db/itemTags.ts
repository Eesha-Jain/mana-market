import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { ItemTag } from '@/types';

interface ItemTagRow {
  id: string;
  user_id: string;
  name: string;
  color: string | null;
  created_at: string;
}

interface UserItemTagRow {
  user_item_id: string;
  tag_id: string;
}

function assertNoError(error: { message?: string } | null, operation: string): void {
  if (error) {
    console.error(`[supabase] ${operation}`, error);
    throw new Error(error.message || `Failed to ${operation}`);
  }
}

function rowToItemTag(row: ItemTagRow): ItemTag {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
  };
}

export async function fetchTags(
  supabase: SupabaseClient,
  userId: string,
): Promise<ItemTag[]> {
  const { data, error } = await supabase
    .from('item_tags')
    .select('id, user_id, name, color, created_at')
    .eq('user_id', userId)
    .order('name', { ascending: true });

  if (error) {
    console.error('[supabase] fetchTags', error);
    throw error;
  }

  return ((data as ItemTagRow[]) ?? []).map(rowToItemTag);
}

export async function createTag(
  supabase: SupabaseClient,
  userId: string,
  name: string,
  color?: string | null,
): Promise<ItemTag> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Tag name is required');

  const { data, error } = await supabase
    .from('item_tags')
    .insert({
      user_id: userId,
      name: trimmed,
      color: color?.trim() || null,
    })
    .select('id, user_id, name, color, created_at')
    .single();

  assertNoError(error, 'create tag');
  return rowToItemTag(data as ItemTagRow);
}

export async function renameTag(
  supabase: SupabaseClient,
  userId: string,
  tagId: string,
  name: string,
): Promise<ItemTag> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Tag name is required');

  const { data, error } = await supabase
    .from('item_tags')
    .update({ name: trimmed })
    .eq('id', tagId)
    .eq('user_id', userId)
    .select('id, user_id, name, color, created_at')
    .single();

  assertNoError(error, 'rename tag');
  return rowToItemTag(data as ItemTagRow);
}

export async function deleteTag(
  supabase: SupabaseClient,
  userId: string,
  tagId: string,
): Promise<void> {
  const { error } = await supabase
    .from('item_tags')
    .delete()
    .eq('id', tagId)
    .eq('user_id', userId);

  assertNoError(error, 'delete tag');
}

export async function fetchTagIdsByUserItemIds(
  supabase: SupabaseClient,
  userItemIds: string[],
): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>();
  if (!userItemIds.length) return result;

  for (const id of userItemIds) {
    result.set(id, []);
  }

  const { data, error } = await supabase
    .from('user_item_tags')
    .select('user_item_id, tag_id')
    .in('user_item_id', userItemIds);

  if (error) {
    console.error('[supabase] fetchTagIdsByUserItemIds', error);
    throw error;
  }

  for (const row of (data as UserItemTagRow[]) ?? []) {
    const list = result.get(row.user_item_id) ?? [];
    list.push(row.tag_id);
    result.set(row.user_item_id, list);
  }

  return result;
}

/** Replace all tag assignments for a single user item. */
export async function setItemTags(
  supabase: SupabaseClient,
  userItemId: string,
  tagIds: string[],
): Promise<void> {
  const uniqueTagIds = [...new Set(tagIds.filter(Boolean))];

  const { error: deleteError } = await supabase
    .from('user_item_tags')
    .delete()
    .eq('user_item_id', userItemId);

  assertNoError(deleteError, 'clear item tags');

  if (!uniqueTagIds.length) return;

  const { error: insertError } = await supabase.from('user_item_tags').insert(
    uniqueTagIds.map(tag_id => ({
      user_item_id: userItemId,
      tag_id,
    })),
  );

  assertNoError(insertError, 'set item tags');
}

/** Bulk-add a tag to many items (idempotent). */
export async function addTagToItems(
  supabase: SupabaseClient,
  userItemIds: string[],
  tagId: string,
): Promise<void> {
  const uniqueItemIds = [...new Set(userItemIds.filter(Boolean))];
  if (!uniqueItemIds.length || !tagId) return;

  const { error } = await supabase.from('user_item_tags').upsert(
    uniqueItemIds.map(user_item_id => ({
      user_item_id,
      tag_id: tagId,
    })),
    { onConflict: 'user_item_id,tag_id', ignoreDuplicates: true },
  );

  assertNoError(error, 'add tag to items');
}
