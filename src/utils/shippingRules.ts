/**
 * Fixed shipping rules (weight / package type / dimensions) per MTG product type.
 *
 * Pack values are ground truth from a successfully uploaded eBay File Exchange
 * CSV. Larger sealed products (boxes, bundles, decks) were not in that upload,
 * so their values are best-guess estimates — review before relying on them.
 */

import type { UserItemWithCatalog } from '../types';
import { getItemTitle } from './items';
import { inferProductTypeFromText } from './productType';

/** eBay File Exchange PackageType enum values used by this app. */
export type EbayPackageType = 'PackageThickEnvelope' | 'USPSLargePack';

export interface ShippingProfile {
  /** Whole pounds (eBay WeightMajor). */
  weightMajor: number;
  /** Remaining ounces (eBay WeightMinor). */
  weightMinor: number;
  packageType: EbayPackageType;
  /** Inches (eBay PackageLength / PackageWidth / PackageDepth). */
  length: number;
  width: number;
  depth: number;
}

const THICK_ENVELOPE = 'PackageThickEnvelope' as const;

/** Validated by the successful eBay upload. */
const BOOSTER_PACK: ShippingProfile = {
  weightMajor: 0, weightMinor: 1, packageType: THICK_ENVELOPE, length: 5, width: 4, depth: 1,
};
const SET_BOOSTER: ShippingProfile = {
  weightMajor: 0, weightMinor: 2, packageType: THICK_ENVELOPE, length: 6, width: 4, depth: 1,
};
const PROMO_PACK: ShippingProfile = {
  weightMajor: 0, weightMinor: 1, packageType: THICK_ENVELOPE, length: 4, width: 3, depth: 1,
};

/** Best-guess values for larger items — not validated by an upload yet. */
const BOOSTER_BOX: ShippingProfile = {
  weightMajor: 3, weightMinor: 0, packageType: THICK_ENVELOPE, length: 12, width: 7, depth: 5,
};
const COLLECTOR_DISPLAY: ShippingProfile = {
  weightMajor: 2, weightMinor: 0, packageType: THICK_ENVELOPE, length: 8, width: 6, depth: 4,
};
const BUNDLE: ShippingProfile = {
  weightMajor: 3, weightMinor: 0, packageType: THICK_ENVELOPE, length: 9, width: 7, depth: 6,
};
const DECK: ShippingProfile = {
  weightMajor: 1, weightMinor: 0, packageType: THICK_ENVELOPE, length: 8, width: 6, depth: 3,
};
const PRERELEASE: ShippingProfile = {
  weightMajor: 0, weightMinor: 12, packageType: THICK_ENVELOPE, length: 7, width: 5, depth: 3,
};
const GENERIC_BOX: ShippingProfile = {
  weightMajor: 2, weightMinor: 0, packageType: THICK_ENVELOPE, length: 10, width: 7, depth: 5,
};

/** Keyed by the product-type labels produced by inferProductTypeFromText. */
export const PACKAGE_RULES: Record<string, ShippingProfile> = {
  'Set Booster Pack': SET_BOOSTER,
  'Collector Booster Pack': SET_BOOSTER,
  'Draft Booster Pack': BOOSTER_PACK,
  'Booster Pack': BOOSTER_PACK,
  'Jumpstart Booster': BOOSTER_PACK,
  'Promo Pack': PROMO_PACK,
  'Foil Promo Pack': PROMO_PACK,
  'Booster Box': BOOSTER_BOX,
  'Collector Booster Display': COLLECTOR_DISPLAY,
  'Bundle': BUNDLE,
  'Gift Bundle': BUNDLE,
  'Commander Deck': DECK,
  'Challenger Deck': DECK,
  'Starter Kit': DECK,
  'Prerelease Pack': PRERELEASE,
  'Box': GENERIC_BOX,
};

/**
 * Unmatched titles default to the standard booster-pack profile — this matches
 * the validated upload, where unclassified items were all single packs.
 */
export const DEFAULT_SHIPPING_PROFILE: ShippingProfile = BOOSTER_PACK;

/** Resolve the shipping profile for an item from its title's product type. */
export function resolveShipping(item: UserItemWithCatalog): ShippingProfile {
  const productType = inferProductTypeFromText(getItemTitle(item));
  if (productType && PACKAGE_RULES[productType]) return PACKAGE_RULES[productType];
  return DEFAULT_SHIPPING_PROFILE;
}
