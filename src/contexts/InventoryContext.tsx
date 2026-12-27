'use client';

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
  type ReactNode,
} from 'react';
import type { Product, UserItem, UserItemWithCatalog, ItemSource, WorkflowStatus } from '../types';
import { productToCatalogSnapshot } from '@/utils/items';
import { LOOKUP_STATUS } from '../types';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import { useUserSettings } from './UserSettingsContext';
import { resolveMarketPricePreference, type UserSettings } from '../utils/settings';
import { getAccessToken } from '@/lib/supabase/client';
import {
  createUserItemAction,
  deleteUserItemAction,
  fetchInventoryAction,
  updateUserItemAction,
  upsertCatalogForUserItemAction,
} from '@/lib/inventory/actions';
import { formatSchemaOrDbError } from '@/utils/schemaError';

type Action =
  | { type: 'SET_ITEMS'; items: UserItemWithCatalog[] }
  | { type: 'ADD_ITEM'; item: UserItemWithCatalog }
  | { type: 'UPDATE_ITEM'; id: string; updates: Partial<UserItemWithCatalog> }
  | { type: 'REMOVE_ITEM'; id: string }
  | { type: 'CLEAR_ITEMS' };

function reducer(items: UserItemWithCatalog[], action: Action): UserItemWithCatalog[] {
  switch (action.type) {
    case 'SET_ITEMS':
      return action.items;
    case 'ADD_ITEM':
      return [...items, action.item];
    case 'UPDATE_ITEM':
      return items.map(i => (i.id === action.id ? { ...i, ...action.updates } : i));
    case 'REMOVE_ITEM':
      return items.filter(i => i.id !== action.id);
    case 'CLEAR_ITEMS':
      return [];
    default:
      return items;
  }
}

interface InventoryContextType {
  items: UserItemWithCatalog[];
  isLoading: boolean;
  addItem: (
    query: string,
    source?: ItemSource,
    overrides?: Partial<UserItem> & { product?: Product },
  ) => Promise<UserItemWithCatalog>;
  updateItem: (id: string, updates: Partial<UserItemWithCatalog>) => void;
  /** Persist review fields (+ optional catalog) immediately — used by upload modal. */
  applyReviewToItem: (
    id: string,
    updates: Partial<UserItem> & { product?: Product; clearCatalog?: boolean },
  ) => Promise<UserItemWithCatalog>;
  removeItem: (id: string) => void;
  refreshItems: (workflowStatus?: WorkflowStatus) => Promise<void>;
  getItemsByWorkflow: (status: WorkflowStatus) => UserItemWithCatalog[];
  /** Ids queued for a forced re-lookup, even if they already have a match. */
  lookupRetryIds: ReadonlySet<string>;
  /** User-prioritized lookup ids, in queue order. */
  lookupPriorityIds: readonly string[];
  /** Queue an item for a fresh online lookup that ignores its current match. */
  requestLookupRetry: (id: string | string[]) => void;
  /** Move a queued or unresolved item to the front when the user opens it. */
  prioritizeLookup: (id: string) => void;
  clearLookupPriority: (id: string) => void;
  clearLookupRetry: (id: string) => void;
  /** Latest in-memory item snapshot (avoids stale closures in background workers). */
  getItemSnapshot: (id: string) => UserItemWithCatalog | undefined;
}

const InventoryContext = createContext<InventoryContextType | null>(null);

function pricingSourceFromSettings(settings: UserSettings): UserItem['pricingSource'] {
  const pref = resolveMarketPricePreference(settings);
  if (pref === 'upc') return 'upc';
  return 'amazon';
}

export function InventoryProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { settings } = useUserSettings();
  const toast = useToast();
  const [items, setItems] = useState<UserItemWithCatalog[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const syncTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  // Keep the first inventory snapshot for this signed-in user for the lifetime
  // of the app shell. Route changes must not trigger another full DB read.
  const loadedUserIdRef = useRef<string | null>(null);
  const [lookupRetryIds, setLookupRetryIds] = useState<Set<string>>(new Set());
  const [lookupPriorityIds, setLookupPriorityIds] = useState<string[]>([]);

  const dispatchItems = useCallback((action: Action) => {
    setItems(prev => {
      const next = reducer(prev, action);
      itemsRef.current = next;
      return next;
    });
  }, []);

  const refreshItems = useCallback(
    async (workflowStatus?: WorkflowStatus) => {
      if (!user) return;
      setIsLoading(true);
      try {
        const token = await getAccessToken();
        if (!token) throw new Error('Not signed in');
        const loaded = await fetchInventoryAction(token, workflowStatus);
        if (workflowStatus) {
          const other = itemsRef.current.filter(i => i.workflowStatus !== workflowStatus);
          dispatchItems({ type: 'SET_ITEMS', items: [...other, ...loaded] });
        } else {
          dispatchItems({ type: 'SET_ITEMS', items: loaded });
        }
      } catch (err) {
        toast.error(formatSchemaOrDbError(err, 'Failed to load inventory.'));
      } finally {
        setIsLoading(false);
      }
    },
    [user, dispatchItems, toast],
  );

  useEffect(() => {
    if (!user) {
      loadedUserIdRef.current = null;
      setLookupRetryIds(new Set());
      setLookupPriorityIds([]);
      dispatchItems({ type: 'CLEAR_ITEMS' });
      setIsLoading(false);
      return;
    }
    if (loadedUserIdRef.current === user.id) return;
    loadedUserIdRef.current = user.id;
    void refreshItems();
    // Intentionally keyed on user id so a new object identity for the same user
    // does not refetch the whole inventory.
  }, [user?.id, dispatchItems, refreshItems]);

  useEffect(() => {
    const timers = syncTimersRef.current;
    return () => {
      timers.forEach(timer => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const addItem = async (
    query: string,
    source: ItemSource = 'manual',
    overrides: Partial<UserItem> & { product?: Product } = {},
  ): Promise<UserItemWithCatalog> => {
    if (!user) throw new Error('Not signed in');

    const { product, ...itemOverrides } = overrides;
    const token = await getAccessToken();
    if (!token) throw new Error('Not signed in');

    const item = await createUserItemAction(token, {
      query,
      source,
      overrides: {
        pricingSource: pricingSourceFromSettings(settings),
        ...itemOverrides,
        lookupStatus:
          itemOverrides.lookupStatus ??
          (product ? LOOKUP_STATUS.Found : LOOKUP_STATUS.Idle),
      },
      catalog: product
        ? {
            upc: product.upc ?? itemOverrides.originalUpc ?? null,
            asin: product.asin ?? null,
            title: product.title,
            description: product.description,
            catalogSnapshot: productToCatalogSnapshot(product),
          }
        : undefined,
    });

    dispatchItems({ type: 'ADD_ITEM', item });
    return item;
  };

  const updateItem = (id: string, updates: Partial<UserItemWithCatalog>) => {
    const previous = itemsRef.current.find(i => i.id === id);
    dispatchItems({ type: 'UPDATE_ITEM', id, updates });

    const existingTimer = syncTimersRef.current.get(id);
    if (existingTimer) clearTimeout(existingTimer);

    syncTimersRef.current.set(
      id,
      setTimeout(() => {
        syncTimersRef.current.delete(id);
        const merged = itemsRef.current.find(i => i.id === id);
        if (!merged || !user) return;

        void getAccessToken().then(token => {
          if (!token) return;
          const { catalog: _catalog, ...userItem } = merged;
          void updateUserItemAction(token, userItem).catch(err => {
            if (previous) {
              dispatchItems({ type: 'UPDATE_ITEM', id, updates: previous });
            }
            toast.error(formatSchemaOrDbError(err, 'Failed to save changes.'));
          });
        });
      }, 400),
    );
  };

  const applyReviewToItem = async (
    id: string,
    updates: Partial<UserItem> & { product?: Product; clearCatalog?: boolean },
  ): Promise<UserItemWithCatalog> => {
    if (!user) throw new Error('Not signed in');
    const token = await getAccessToken();
    if (!token) throw new Error('Not signed in');

    const { product, clearCatalog, ...itemUpdates } = updates;
    const existing = itemsRef.current.find(i => i.id === id);
    if (!existing) throw new Error('Item not found');

    let next: UserItemWithCatalog = {
      ...existing,
      ...itemUpdates,
      updatedAt: new Date().toISOString(),
    };

    if (product) {
      next = await upsertCatalogForUserItemAction(token, id, {
        upc: product.upc ?? itemUpdates.originalUpc ?? existing.originalUpc ?? null,
        asin: product.asin ?? null,
        title: product.title,
        description: product.description,
        catalogSnapshot: productToCatalogSnapshot(product),
      });
      next = {
        ...next,
        ...itemUpdates,
        catalog: next.catalog ?? existing.catalog,
        updatedAt: new Date().toISOString(),
      };
    } else if (clearCatalog) {
      next = {
        ...next,
        itemId: null,
        catalog: null,
      };
    }

    try {
      const { catalog: _catalog, ...userItem } = next;
      await updateUserItemAction(token, userItem);
      dispatchItems({ type: 'UPDATE_ITEM', id, updates: next });
      return next;
    } catch (err) {
      throw new Error(formatSchemaOrDbError(err, 'Failed to save item.'));
    }
  };

  const removeItem = (id: string) => {
    const previous = itemsRef.current.find(i => i.id === id);
    dispatchItems({ type: 'REMOVE_ITEM', id });
    void getAccessToken().then(token => {
      if (!token) {
        if (previous) dispatchItems({ type: 'ADD_ITEM', item: previous });
        return;
      }
      void deleteUserItemAction(token, id).catch(err => {
        if (previous) dispatchItems({ type: 'ADD_ITEM', item: previous });
        toast.error(err instanceof Error ? err.message : 'Failed to delete item');
      });
    });
  };

  const requestLookupRetry = useCallback(
    (id: string | string[]) => {
      const ids = [...new Set(Array.isArray(id) ? id : [id])];
      if (!ids.length) return;
      setLookupPriorityIds(prev => [...ids, ...prev.filter(value => !ids.includes(value))]);
      setLookupRetryIds(prev => {
        const next = new Set(prev);
        for (const value of ids) next.add(value);
        return next;
      });
      for (const value of ids) {
        dispatchItems({
          type: 'UPDATE_ITEM',
          id: value,
          updates: { lookupStatus: LOOKUP_STATUS.Idle },
        });
      }
    },
    [dispatchItems],
  );

  const prioritizeLookup = useCallback(
    (id: string) => {
      const item = itemsRef.current.find(candidate => candidate.id === id);
      if (!item) return;

      if (
        item.lookupStatus === LOOKUP_STATUS.NotFound ||
        item.lookupStatus === LOOKUP_STATUS.Unavailable ||
        item.lookupStatus === LOOKUP_STATUS.Ambiguous
      ) {
        setLookupRetryIds(prev => new Set(prev).add(id));
        dispatchItems({
          type: 'UPDATE_ITEM',
          id,
          updates: { lookupStatus: LOOKUP_STATUS.Idle },
        });
      } else if (item.lookupStatus !== LOOKUP_STATUS.Idle) {
        // An active lookup is already ahead of every queued item.
        return;
      }

      setLookupPriorityIds(prev => [id, ...prev.filter(value => value !== id)]);
    },
    [dispatchItems],
  );

  const clearLookupPriority = useCallback((id: string) => {
    setLookupPriorityIds(prev => prev.filter(value => value !== id));
  }, []);

  const clearLookupRetry = useCallback((id: string) => {
    setLookupRetryIds(prev => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const getItemSnapshot = useCallback(
    (id: string) => itemsRef.current.find(i => i.id === id),
    [],
  );

  const getItemsByWorkflow = (status: WorkflowStatus) =>
    items.filter(i => i.workflowStatus === status);

  return (
    <InventoryContext.Provider
      value={{
        items,
        isLoading,
        addItem,
        updateItem,
        applyReviewToItem,
        removeItem,
        refreshItems,
        getItemsByWorkflow,
        lookupRetryIds,
        lookupPriorityIds,
        requestLookupRetry,
        prioritizeLookup,
        clearLookupPriority,
        clearLookupRetry,
        getItemSnapshot,
      }}
    >
      {children}
    </InventoryContext.Provider>
  );
}

export function useInventory() {
  const ctx = useContext(InventoryContext);
  if (!ctx) throw new Error('useInventory must be inside <InventoryProvider>');
  return ctx;
}

/** @deprecated Use useInventory */
export function useItems() {
  return useInventory();
}
