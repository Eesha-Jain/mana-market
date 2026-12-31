import { LOOKUP_STATUS, WORKFLOW_STATUS, type UserItemWithCatalog } from '@/types';

export function getAttentionLabel(item: UserItemWithCatalog): string | null {
  if (item.lookupStatus === LOOKUP_STATUS.Ambiguous) return 'Choose match';
  if (item.lookupStatus === LOOKUP_STATUS.Unavailable) return 'Lookup unavailable';
  if (item.lookupStatus === LOOKUP_STATUS.NotFound) return 'Check match';
  if (item.lookupStatus === LOOKUP_STATUS.Idle || item.lookupStatus === LOOKUP_STATUS.Searching) return 'Lookup pending';
  if (!item.condition) return 'Set condition';
  if (item.workflowStatus === WORKFLOW_STATUS.Draft && !(item.price > 0)) return 'Set price';
  return null;
}

export function getAttentionTone(item: UserItemWithCatalog): 'warning' | 'danger' | 'pending' {
  if (item.lookupStatus === LOOKUP_STATUS.Unavailable) return 'danger';
  if (item.lookupStatus === LOOKUP_STATUS.Idle || item.lookupStatus === LOOKUP_STATUS.Searching) return 'pending';
  return 'warning';
}

export type QuickItemUpdates = Partial<Pick<UserItemWithCatalog, 'price' | 'quantity' | 'pricingMode'>>;
