'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { ItemTag } from '@/types';
import { useAuth } from './AuthContext';
import { useInventory } from './InventoryContext';
import { useToast } from './ToastContext';
import { getAccessToken } from '@/lib/supabase/client';
import {
  addTagToItemsAction,
  createTagAction,
  deleteTagAction,
  fetchTagIdsByUserItemIdsAction,
  fetchTagsAction,
  renameTagAction,
  setItemTagsAction,
} from '@/lib/inventory/tagActions';
import { formatSchemaOrDbError } from '@/utils/schemaError';

const DEFAULT_TAG_COLORS = ['#7d9a6f', '#c4a35a', '#6b8f9a', '#b87d6a', '#8a9070'];

interface TagsContextType {
  tags: ItemTag[];
  isLoading: boolean;
  createTag: (name: string, color?: string | null) => Promise<ItemTag>;
  deleteTag: (tagId: string) => Promise<void>;
  renameTag: (tagId: string, name: string) => Promise<void>;
  getTagIdsForItem: (userItemId: string) => string[];
  setItemTags: (userItemId: string, tagIds: string[]) => Promise<void>;
  addTagToSelected: (userItemIds: string[], tagId: string) => Promise<void>;
  refreshTags: () => Promise<void>;
}

const TagsContext = createContext<TagsContextType | null>(null);

function nextDefaultColor(existing: ItemTag[]): string {
  return DEFAULT_TAG_COLORS[existing.length % DEFAULT_TAG_COLORS.length] ?? '#7d9a6f';
}

export function TagsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { items } = useInventory();
  const toast = useToast();
  const [tags, setTags] = useState<ItemTag[]>([]);
  const [itemTagMap, setItemTagMap] = useState<Map<string, string[]>>(() => new Map());
  const [isLoading, setIsLoading] = useState(false);
  const itemIdsKey = useMemo(
    () =>
      items
        .map(i => i.id)
        .sort()
        .join(','),
    [items],
  );

  const refreshTags = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Not signed in');
      const loaded = await fetchTagsAction(token);
      setTags(loaded);
    } catch (err) {
      toast.error(formatSchemaOrDbError(err, 'Failed to load tags.'));
    } finally {
      setIsLoading(false);
    }
  }, [user, toast]);

  const refreshItemTags = useCallback(
    async (userItemIds: string[]) => {
      if (!user) return;
      if (!userItemIds.length) {
        setItemTagMap(new Map());
        return;
      }
      try {
        const token = await getAccessToken();
        if (!token) throw new Error('Not signed in');
        const record = await fetchTagIdsByUserItemIdsAction(token, userItemIds);
        setItemTagMap(new Map(Object.entries(record)));
      } catch (err) {
        toast.error(formatSchemaOrDbError(err, 'Failed to load item tags.'));
      }
    },
    [user, toast],
  );

  useEffect(() => {
    if (!user) {
      setTags([]);
      setItemTagMap(new Map());
      setIsLoading(false);
      return;
    }
    void refreshTags();
  }, [user, refreshTags]);

  useEffect(() => {
    if (!user) return;
    const ids = itemIdsKey.length > 0 ? itemIdsKey.split(',') : [];
    void refreshItemTags(ids);
  }, [user, itemIdsKey, refreshItemTags]);

  const createTag = async (name: string, color?: string | null): Promise<ItemTag> => {
    if (!user) throw new Error('Not signed in');
    const token = await getAccessToken();
    if (!token) throw new Error('Not signed in');

    try {
      const resolvedColor = color === undefined ? nextDefaultColor(tags) : color;
      const tag = await createTagAction(token, name, resolvedColor);
      setTags(prev => [...prev, tag].sort((a, b) => a.name.localeCompare(b.name)));
      return tag;
    } catch (err) {
      const message = formatSchemaOrDbError(err, 'Failed to create tag.');
      toast.error(message);
      throw new Error(message);
    }
  };

  const deleteTag = async (tagId: string): Promise<void> => {
    if (!user) throw new Error('Not signed in');
    const previousTags = tags;
    const previousMap = itemTagMap;
    setTags(prev => prev.filter(t => t.id !== tagId));
    setItemTagMap(prev => {
      const next = new Map(prev);
      for (const [itemId, tagIds] of next) {
        if (tagIds.includes(tagId)) {
          next.set(
            itemId,
            tagIds.filter(id => id !== tagId),
          );
        }
      }
      return next;
    });

    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Not signed in');
      await deleteTagAction(token, tagId);
    } catch (err) {
      setTags(previousTags);
      setItemTagMap(previousMap);
      toast.error(formatSchemaOrDbError(err, 'Failed to delete tag.'));
      throw err;
    }
  };

  const renameTag = async (tagId: string, name: string): Promise<void> => {
    if (!user) throw new Error('Not signed in');
    const token = await getAccessToken();
    if (!token) throw new Error('Not signed in');

    try {
      const updated = await renameTagAction(token, tagId, name);
      setTags(prev =>
        prev
          .map(t => (t.id === tagId ? updated : t))
          .sort((a, b) => a.name.localeCompare(b.name)),
      );
    } catch (err) {
      const message = formatSchemaOrDbError(err, 'Failed to rename tag.');
      toast.error(message);
      throw new Error(message);
    }
  };

  const getTagIdsForItem = useCallback(
    (userItemId: string): string[] => itemTagMap.get(userItemId) ?? [],
    [itemTagMap],
  );

  const setItemTags = async (userItemId: string, tagIds: string[]): Promise<void> => {
    if (!user) throw new Error('Not signed in');
    const unique = [...new Set(tagIds)];
    const previous = itemTagMap.get(userItemId) ?? [];
    setItemTagMap(prev => {
      const next = new Map(prev);
      next.set(userItemId, unique);
      return next;
    });

    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Not signed in');
      await setItemTagsAction(token, userItemId, unique);
    } catch (err) {
      setItemTagMap(prev => {
        const next = new Map(prev);
        next.set(userItemId, previous);
        return next;
      });
      toast.error(formatSchemaOrDbError(err, 'Failed to update item tags.'));
      throw err;
    }
  };

  const addTagToSelected = async (userItemIds: string[], tagId: string): Promise<void> => {
    if (!user) throw new Error('Not signed in');
    const uniqueItemIds = [...new Set(userItemIds.filter(Boolean))];
    if (!uniqueItemIds.length || !tagId) return;

    const previousMap = itemTagMap;
    setItemTagMap(prev => {
      const next = new Map(prev);
      for (const itemId of uniqueItemIds) {
        const existing = next.get(itemId) ?? [];
        if (!existing.includes(tagId)) {
          next.set(itemId, [...existing, tagId]);
        }
      }
      return next;
    });

    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Not signed in');
      await addTagToItemsAction(token, uniqueItemIds, tagId);
      const tagName = tags.find(t => t.id === tagId)?.name;
      toast.success(
        tagName
          ? `Tagged ${uniqueItemIds.length} item${uniqueItemIds.length !== 1 ? 's' : ''} with “${tagName}”.`
          : `Tagged ${uniqueItemIds.length} item${uniqueItemIds.length !== 1 ? 's' : ''}.`,
      );
    } catch (err) {
      setItemTagMap(previousMap);
      toast.error(formatSchemaOrDbError(err, 'Failed to add tag to items.'));
      throw err;
    }
  };

  return (
    <TagsContext.Provider
      value={{
        tags,
        isLoading,
        createTag,
        deleteTag,
        renameTag,
        getTagIdsForItem,
        setItemTags,
        addTagToSelected,
        refreshTags,
      }}
    >
      {children}
    </TagsContext.Provider>
  );
}

export function useTags() {
  const ctx = useContext(TagsContext);
  if (!ctx) throw new Error('useTags must be inside <TagsProvider>');
  return ctx;
}
