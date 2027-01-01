'use client';

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
  useMemo,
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
  cancelLookupJobsForItemAction,
  enqueueLookupJobsAction,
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
  /** Apply worker state/results locally; the lookup job action persists them. */
  patchItemLocal: (id: string, updates: Partial<UserItemWithCatalog>) => void;
  /** Persist review fields (+ optional catalog) immediately — used by upload modal. */
  applyReviewToItem: (
    id: string,
    updates: Partial<UserItem> & { product?: Product; clearCatalog?: boolean },
  ) => Promise<UserItemWithCatalog>;
  removeItem: (id: string) => void;
  refreshItems: (workflowStatus?: WorkflowStatus) => Promise<void>;
  getItemsByWorkflow: (status: WorkflowStatus) => UserItemWithCatalog[];
  /** Queue an item for a fresh online lookup that ignores its current match. */
  requestLookupRetry: (
    id: string | string[],
    options?: { query?: string; prioritize?: boolean },
  ) => Promise<void>;
  /** Move a queued or unresolved item to the front when the user opens it. */
  prioritizeLookup: (id: string) => Promise<void>;
  /** Latest in-memory item snapshot (avoids stale closures in background workers). */
  getItemSnapshot: (id: string) => UserItemWithCatalog | undefined;
}

const InventoryContext = createContext<InventoryContextType | null>(null);
type InventoryActionsContextType = Omit<InventoryContextType, 'items' | 'isLoading' | 'getItemsByWorkflow'>;
const InventoryActionsContext = createContext<InventoryActionsContextType | null>(null);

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
  const [isLoading, setIsLoading] = useState(true);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const syncTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  // Keep the first inventory snapshot for this signed-in user for the lifetime
  // of the app shell. Route changes must not trigger another full DB read.
  const loadedUserIdRef = useRef<string | null>(null);
  // Prevent automatic retry loops after an initial failure. A manual refresh
  // still retries, and only successful full loads populate loadedUserIdRef.
  const attemptedUserIdRef = useRef<string | null>(null);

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
          loadedUserIdRef.current = user.id;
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
      attemptedUserIdRef.current = null;
      dispatchItems({ type: 'CLEAR_ITEMS' });
      setIsLoading(false);
      return;
    }
    if (loadedUserIdRef.current === user.id || attemptedUserIdRef.current === user.id) return;
    attemptedUserIdRef.current = user.id;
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

  const addItem = useCallback(async (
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
        lookupStatus: itemOverrides.lookupStatus ?? (product ? LOOKUP_STATUS.Found : LOOKUP_STATUS.Idle),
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
    window.dispatchEvent(new Event('lookup-queue-updated'));
    return item;
  }, [dispatchItems, settings, user]);

  const updateItem = useCallback((id: string, updates: Partial<UserItemWithCatalog>) => {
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
  }, [dispatchItems, toast, user]);

  const patchItemLocal = useCallback(
    (id: string, updates: Partial<UserItemWithCatalog>) => {
      dispatchItems({ type: 'UPDATE_ITEM', id, updates });
    },
    [dispatchItems],
  );

  const applyReviewToItem = useCallback(async (
    id: string,
    updates: Partial<UserItem> & { product?: Product; clearCatalog?: boolean },
  ): Promise<UserItemWithCatalog> => {
    if (!user) throw new Error('Not signed in');
    const token = await getAccessToken();
    if (!token) throw new Error('Not signed in');

    const { product, clearCatalog, ...itemUpdates } = updates;
    const existing = itemsRef.current.find(i => i.id === id);
    if (!existing) throw new Error('Item not found');
    const lookupInputsChanged =
      (itemUpdates.query !== undefined && itemUpdates.query !== existing.query) ||
      (itemUpdates.originalUpc !== undefined && itemUpdates.originalUpc !== existing.originalUpc) ||
      (itemUpdates.originalSku !== undefined && itemUpdates.originalSku !== existing.originalSku);
    const shouldRestartLookup = !product && lookupInputsChanged && !existing.itemId;

    if (shouldRestartLookup) {
      await cancelLookupJobsForItemAction(token, id);
    }

    let next: UserItemWithCatalog = {
      ...existing,
      ...itemUpdates,
      ...(shouldRestartLookup ? { lookupStatus: LOOKUP_STATUS.Idle, lookupCandidates: [] } : {}),
      updatedAt: new Date().toISOString(),
    };

    if (product) {
      await cancelLookupJobsForItemAction(token, id);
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
        lookupCandidates: [],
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
      if (shouldRestartLookup) {
        await enqueueLookupJobsAction(token, [id], { force: true });
        window.dispatchEvent(new Event('lookup-queue-updated'));
      }
      return next;
    } catch (err) {
      throw new Error(formatSchemaOrDbError(err, 'Failed to save item.'));
    }
  }, [dispatchItems, user]);

  const removeItem = useCallback((id: string) => {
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
  }, [dispatchItems, toast]);

  const requestLookupRetry = useCallback(
    async (id: string | string[], options: { query?: string; prioritize?: boolean } = {}) => {
      const ids = [...new Set(Array.isArray(id) ? id : [id])];
      if (!ids.length) return;
      const token = await getAccessToken();
      if (!token) throw new Error('Not signed in');
      const queryByItem = options.query && ids.length === 1 ? { [ids[0]!]: options.query } : undefined;
      await enqueueLookupJobsAction(token, ids, {
        force: true,
        prioritize: options.prioritize,
        queryByItem,
      });
      for (const value of ids) {
        dispatchItems({
          type: 'UPDATE_ITEM',
          id: value,
          updates: {
            lookupStatus: LOOKUP_STATUS.Idle,
            ...(queryByItem ? { query: queryByItem[value] } : {}),
          },
        });
      }
      window.dispatchEvent(new Event('lookup-queue-updated'));
    },
    [dispatchItems],
  );

  const prioritizeLookup = useCallback(
    async (id: string) => {
      const item = itemsRef.current.find(candidate => candidate.id === id);
      if (!item) return;

      const force =
        item.lookupStatus === LOOKUP_STATUS.NotFound ||
        item.lookupStatus === LOOKUP_STATUS.Unavailable ||
        item.lookupStatus === LOOKUP_STATUS.Ambiguous;
      if (item.lookupStatus === LOOKUP_STATUS.Searching || item.lookupStatus === LOOKUP_STATUS.Found) {
        return;
      }
      const token = await getAccessToken();
      if (!token) throw new Error('Not signed in');
      await enqueueLookupJobsAction(token, [id], { force, prioritize: true });
      dispatchItems({ type: 'UPDATE_ITEM', id, updates: { lookupStatus: LOOKUP_STATUS.Idle } });
      window.dispatchEvent(new Event('lookup-queue-updated'));
    },
    [dispatchItems],
  );

  const getItemSnapshot = useCallback(
    (id: string) => itemsRef.current.find(i => i.id === id),
    [],
  );

  const getItemsByWorkflow = (status: WorkflowStatus) =>
    items.filter(i => i.workflowStatus === status);

  const actions = useMemo<InventoryActionsContextType>(() => ({
    addItem,
    updateItem,
    patchItemLocal,
    applyReviewToItem,
    removeItem,
    refreshItems,
    requestLookupRetry,
    prioritizeLookup,
    getItemSnapshot,
  }), [addItem, applyReviewToItem, getItemSnapshot, patchItemLocal, prioritizeLookup, refreshItems, removeItem, requestLookupRetry, updateItem]);

  return (
    <InventoryActionsContext.Provider value={actions}>
      <InventoryContext.Provider value={{ items, isLoading, ...actions, getItemsByWorkflow }}>
        {children}
      </InventoryContext.Provider>
    </InventoryActionsContext.Provider>
  );
}

export function useInventory() {
  const ctx = useContext(InventoryContext);
  if (!ctx) throw new Error('useInventory must be inside <InventoryProvider>');
  return ctx;
}

/** Subscribe to stable inventory operations without rerendering for item changes. */
export function useInventoryActions() {
  const ctx = useContext(InventoryActionsContext);
  if (!ctx) throw new Error('useInventoryActions must be inside <InventoryProvider>');
  return ctx;
}

/** @deprecated Use useInventory */
export function useItems() {
  return useInventory();
}
