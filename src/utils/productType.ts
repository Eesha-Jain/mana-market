/** MTG sealed product types detectable from OCR or listing titles. */

import type { ItemListing } from '../types';
import { getItemTitle } from './items';

const PRODUCT_TYPE_PATTERNS: { pattern: RegExp; label: string }[] = [
  { pattern: /collector\s*booster\s*(?:display|box)/i, label: 'Collector Booster Display' },
  { pattern: /collector\s*booster/i,           label: 'Collector Booster Pack' },
  { pattern: /set\s*booster\s*(?:display|box)/i, label: 'Set Booster Box' },
  { pattern: /set\s*booster/i,                 label: 'Set Booster Pack' },
  { pattern: /(?:draft|play)\s*booster\s*(?:display|box)/i, label: 'Booster Box' },
  { pattern: /draft\s*booster|play\s*booster/i, label: 'Draft Booster Pack' },
  { pattern: /foil\s*promo\s*pack/i,            label: 'Foil Promo Pack' },
  { pattern: /promo\s*pack/i,                   label: 'Promo Pack' },
  { pattern: /booster\s*box|booster\s*display/i, label: 'Booster Box' },
  { pattern: /gift\s*bundle/i,                  label: 'Gift Bundle' },
  { pattern: /bundle/i,                         label: 'Bundle' },
  { pattern: /commander\s*deck/i,               label: 'Commander Deck' },
  { pattern: /prerelease\s*pack/i,              label: 'Prerelease Pack' },
  { pattern: /starter\s*kit/i,                  label: 'Starter Kit' },
  { pattern: /jumpstart/i,                      label: 'Jumpstart Booster' },
  { pattern: /challenger\s*deck/i,              label: 'Challenger Deck' },
  { pattern: /booster\s*pack/i,                 label: 'Booster Pack' },
  { pattern: /\bbox\b/i,                        label: 'Box' },
];

/** Infer product type from text Tesseract actually read — pattern matches only. */
export function inferProductTypeFromText(text: string): string | null {
  const flat = text.replace(/\s+/g, ' ');

  for (const { pattern, label } of PRODUCT_TYPE_PATTERNS) {
    if (pattern.test(flat)) return label;
  }

  if (/\bcomm\w{0,6}\s*deck\b/i.test(flat)) return 'Commander Deck';
  if (/\bcmdr\s*deck\b/i.test(flat)) return 'Commander Deck';

  return null;
}

/** Resolved product type for an item — inferred from title. */
export function resolveItemProductType(item: ItemListing): string | null {
  return inferProductTypeFromText(getItemTitle(item));
}

// ── Unit groups ───────────────────────────────────────────────────────────────

/**
 * What kind of thing you are buying. A pack and a display box of the same set
 * are different products at wildly different prices, so a match that changes
 * the unit is never a safe auto-accept.
 */
export type ProductUnit = 'pack' | 'multipack' | 'deck' | 'bundle' | 'unknown';

const UNIT_BY_TYPE: Record<string, ProductUnit> = {
  'Collector Booster Display': 'multipack',
  'Set Booster Box': 'multipack',
  'Booster Box': 'multipack',
  Box: 'multipack',
  'Collector Booster Pack': 'pack',
  'Set Booster Pack': 'pack',
  'Draft Booster Pack': 'pack',
  'Booster Pack': 'pack',
  'Promo Pack': 'pack',
  'Foil Promo Pack': 'pack',
  'Prerelease Pack': 'pack',
  'Jumpstart Booster': 'pack',
  'Commander Deck': 'deck',
  'Challenger Deck': 'deck',
  'Starter Kit': 'deck',
  Bundle: 'bundle',
  'Gift Bundle': 'bundle',
};

export function productUnitForType(type: string | null | undefined): ProductUnit {
  if (!type) return 'unknown';
  return UNIT_BY_TYPE[type] ?? 'unknown';
}

export type TypeConflict = 'none' | 'subtype' | 'unit';

/**
 * Compare the product type asked for against the product type matched.
 * `unit` means pack-vs-box (never auto-accept). `subtype` means the same unit but
 * a different product line, e.g. collector vs draft booster — same shape, very
 * different value.
 */
export function compareProductTypes(
  expected: string | null | undefined,
  actual: string | null | undefined,
): TypeConflict {
  if (!expected || !actual) return 'none';
  if (expected === actual) return 'none';

  const expectedUnit = productUnitForType(expected);
  const actualUnit = productUnitForType(actual);
  if (expectedUnit === 'unknown' || actualUnit === 'unknown') return 'none';
  if (expectedUnit !== actualUnit) return 'unit';

  return 'subtype';
}

// ── Pack quantity ─────────────────────────────────────────────────────────────

/**
 * Pack counts for sealed displays, used when a listing names the product but not
 * the count. Wizards varies these by product line.
 */
const DEFAULT_PACK_COUNT: Record<string, number> = {
  'Booster Box': 36,
  'Set Booster Box': 30,
  'Collector Booster Display': 12,
  Bundle: 8,
  'Gift Bundle': 8,
};

const EXPLICIT_COUNT_PATTERNS: RegExp[] = [
  /\bbox\s+of\s+(\d{1,3})\b/i,
  /\blot\s+of\s+(\d{1,3})\b/i,
  /\b(\d{1,3})\s*[-\s]?\s*(?:count|ct)\b/i,
  /\b(\d{1,3})\s*[-\s]?\s*pack(?:s|et|ets)?\b/i,
  /\b(\d{1,3})\s*x\s*(?:booster|pack|draft|set|collector)/i,
  /\b(\d{1,3})\s+(?:booster\s+)?packs\b/i,
];

/**
 * How many packs a title describes, or null when it cannot be determined.
 * Explicit counts win over the product-type default so "Booster Box (24 packs)"
 * is read as 24 rather than the usual 36.
 */
export function packQuantityFromTitle(title: string): number | null {
  const flat = title.replace(/\s+/g, ' ');

  for (const pattern of EXPLICIT_COUNT_PATTERNS) {
    const match = flat.match(pattern);
    const value = match?.[1] ? Number.parseInt(match[1], 10) : NaN;
    if (Number.isFinite(value) && value > 0 && value <= 500) return value;
  }

  const type = inferProductTypeFromText(flat);
  if (type && DEFAULT_PACK_COUNT[type] != null) return DEFAULT_PACK_COUNT[type]!;

  // "case" is always a multiple of displays — treat as bulk, not a single pack.
  if (/\bcase\b/i.test(flat)) return null;

  if (productUnitForType(type) === 'pack') return 1;

  return null;
}

/** Short label for a pack count, e.g. "single pack" or "36-pack display". */
export function describePackQuantity(quantity: number | null | undefined): string | null {
  if (quantity == null) return null;
  if (quantity === 1) return 'single pack';
  return `${quantity}-pack`;
}

/**
 * True when two titles describe meaningfully different quantities — the check
 * that stops a 36-pack display from setting the price of one booster pack.
 */
export function packQuantitiesConflict(expectedTitle: string, actualTitle: string): boolean {
  const expected = packQuantityFromTitle(expectedTitle);
  const actual = packQuantityFromTitle(actualTitle);
  if (expected == null || actual == null) return false;
  return expected !== actual;
}
