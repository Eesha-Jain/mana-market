/**
 * eBay File Exchange (bulk listing) CSV builder.
 *
 * Reproduces the exact fixed-schema template validated by a successful upload
 * to eBay: an Info metadata row, the category-2552 (CCG Sealed Packs) header
 * row, and one "Add" row per item.
 */

import type { ItemCondition, UserItemWithCatalog } from '../types';
import { escapeCsvField } from './csv';
import { getItemPictureUrls, getItemTitle } from './items';
import { calculateDraftPrice, resolveItemMarketPrice } from './pricing';
import { resolveShipping } from './shippingRules';

export interface EbaySellerConfig {
  /** Item location shown on the listing, e.g. "Bellevue, WA". */
  location: string;
  postalCode: string;
  /** eBay business-policy names — must match the seller account exactly. */
  shippingProfile: string;
  returnProfile: string;
  paymentProfile: string;
}

/** eBay category 2552 — Collectible Card Games > CCG Sealed Packs. */
const EBAY_CCG_SEALED_PACKS_CATEGORY = '2552';

const EBAY_TITLE_MAX_LENGTH = 80;

/** eBay condition IDs. Only New (1000) is validated by the successful upload. */
const CONDITION_IDS: Record<ItemCondition, number> = {
  'New': 1000,
  'Like New': 2750,
  'Very Good': 4000,
  'Good': 5000,
  'Acceptable': 6000,
  'For Parts or Not Working': 7000,
};

/** Header row copied verbatim from the validated File Exchange template. */
export const FILE_EXCHANGE_HEADERS = [
  '*Action(SiteID=US|Country=US|Currency=USD|Version=1193|CC=UTF-8)',
  'CustomLabel',
  '*Category',
  'StoreCategory',
  '*Title',
  'Subtitle',
  'Relationship',
  'RelationshipDetails',
  'ScheduleTime',
  '*ConditionID',
  'C:Brand',
  'C:Game Title',
  'C:Character Family',
  'C:Type',
  'C:Edition',
  'C:Max. Number of Players',
  'C:Theme',
  'C:Year',
  'C:Age Level',
  'C:Award',
  'C:MPN',
  'C:Min. Number of Players',
  'C:California Prop 65 Warning',
  'C:Country of Origin',
  'PicURL',
  'GalleryType',
  'VideoID',
  '*Description',
  '*Format',
  '*Duration',
  '*StartPrice',
  'BuyItNowPrice',
  'BestOfferEnabled',
  'BestOfferAutoAcceptPrice',
  'MinimumBestOfferPrice',
  '*Quantity',
  'ImmediatePayRequired',
  '*Location',
  'PostalCode',
  'WeightMajor',
  'WeightMinor',
  'PackageType',
  'PackageLength',
  'PackageWidth',
  'PackageDepth',
  'AdditionalDetails',
  'ProductCompliancePolicyID',
  'Regional ProductCompliancePolicies',
  'Product Safety Pictograms',
  'Product Safety Statements',
  'Product Safety Component',
  'Regulatory Document Ids',
  'Manufacturer Name',
  'Manufacturer AddressLine1',
  'Manufacturer AddressLine2',
  'Manufacturer City',
  'Manufacturer Country',
  'Manufacturer PostalCode',
  'Manufacturer StateOrProvince',
  'Manufacturer Phone',
  'Manufacturer Email',
  'Manufacturer ContactURL',
  'Responsible Person 1',
  'Responsible Person 1 Type',
  'Responsible Person 1 AddressLine1',
  'Responsible Person 1 AddressLine2',
  'Responsible Person 1 City',
  'Responsible Person 1 Country',
  'Responsible Person 1 PostalCode',
  'Responsible Person 1 StateOrProvince',
  'Responsible Person 1 Phone',
  'Responsible Person 1 Email',
  'Responsible Person 1 ContactURL',
  'ShippingProfileName',
  'ReturnProfileName',
  'PaymentProfileName',
] as const;

type FileExchangeHeader = (typeof FILE_EXCHANGE_HEADERS)[number];

function buildInfoRow(): string {
  // eBay's exported template pads this row with 2 fields beyond the header.
  const cells = new Array<string>(FILE_EXCHANGE_HEADERS.length + 2).fill('');
  cells[0] = 'Info';
  cells[1] = 'Version=1.0.0';
  cells[2] = 'Template=fx_category_template_EBAY_US';
  return cells.join(',');
}

function buildTitle(base: string, condition: ItemCondition): string {
  const suffix = condition === 'New' ? ' - New Sealed' : ` - ${condition}`;
  const title = `${base}${suffix}`;
  if (title.length <= EBAY_TITLE_MAX_LENGTH) return title;
  return base.slice(0, EBAY_TITLE_MAX_LENGTH);
}

function buildDescription(base: string, condition: ItemCondition): string {
  if (condition === 'New') {
    return `New, sealed: ${base}. Condition: New.`;
  }
  return `${base}. Condition: ${condition}.`;
}

function resolveListPrice(item: UserItemWithCatalog): number | null {
  const market = resolveItemMarketPrice(item);
  const price =
    calculateDraftPrice(market, {
      pricingMode: item.pricingMode,
      percentBelow: item.percentBelow,
      manualPrice: item.price,
    }) ?? item.price;
  return price > 0 ? price : null;
}

function buildItemRow(
  item: UserItemWithCatalog,
  seller: EbaySellerConfig,
): string | null {
  const condition: ItemCondition = item.condition ?? 'New';
  const price = resolveListPrice(item);
  if (price === null) return null;

  const base = getItemTitle(item);
  const shipping = resolveShipping(item);

  const values: Partial<Record<FileExchangeHeader, string>> = {
    '*Action(SiteID=US|Country=US|Currency=USD|Version=1193|CC=UTF-8)': 'Add',
    '*Category': EBAY_CCG_SEALED_PACKS_CATEGORY,
    '*Title': buildTitle(base, condition),
    '*ConditionID': String(CONDITION_IDS[condition] ?? CONDITION_IDS.New),
    'PicURL': getItemPictureUrls(item).join('|'),
    '*Description': buildDescription(base, condition),
    '*Format': 'FixedPrice',
    '*Duration': 'GTC',
    '*StartPrice': price.toFixed(2),
    '*Quantity': String(item.quantity),
    '*Location': seller.location,
    'PostalCode': seller.postalCode,
    'WeightMajor': String(shipping.weightMajor),
    'WeightMinor': String(shipping.weightMinor),
    'PackageType': shipping.packageType,
    'PackageLength': String(shipping.length),
    'PackageWidth': String(shipping.width),
    'PackageDepth': String(shipping.depth),
    'ShippingProfileName': seller.shippingProfile,
    'ReturnProfileName': seller.returnProfile,
    'PaymentProfileName': seller.paymentProfile,
  };

  return FILE_EXCHANGE_HEADERS
    .map(header => escapeCsvField(values[header] ?? ''))
    .join(',');
}

export interface EbayFileExchangeResult {
  content: string;
  /** Only the rows that actually made it into the file (priced items). */
  includedItems: UserItemWithCatalog[];
  /** Candidates that were skipped because they had no resolvable price. */
  skippedCount: number;
}

/**
 * Build the full File Exchange CSV (Info row + header + one Add row per item).
 * Items without a resolvable price are skipped — eBay rejects rows missing
 * the required *StartPrice.
 */
export function buildEbayFileExchangeCsv(
  items: UserItemWithCatalog[],
  seller: EbaySellerConfig,
): EbayFileExchangeResult {
  const rows = [buildInfoRow(), FILE_EXCHANGE_HEADERS.join(',')];
  const includedItems: UserItemWithCatalog[] = [];
  for (const item of items) {
    const row = buildItemRow(item, seller);
    if (row) {
      rows.push(row);
      includedItems.push(item);
    }
  }
  // UTF-8 BOM, matching the template eBay exports (header declares CC=UTF-8).
  return {
    content: '\ufeff' + rows.join('\r\n'),
    includedItems,
    skippedCount: items.length - includedItems.length,
  };
}

/** Count of items that would produce a row (i.e. have a resolvable price). */
export function countExportableFileExchangeItems(items: UserItemWithCatalog[]): number {
  return items.filter(item => resolveListPrice(item) !== null).length;
}
