import type { PricingMode, MarketPricePreference, DefaultPricingDraft } from '../types';
import type { EbaySellerConfig } from './ebayFileExchange';
import { DEFAULT_TITLE_TEMPLATE } from './titleTemplate';

export type TextCaseFormat = 'as_detected' | 'lowercase' | 'sentence' | 'title' | 'upper';

export const TEXT_CASE_OPTIONS: { value: TextCaseFormat; label: string }[] = [
  { value: 'as_detected', label: 'As detected (no change)' },
  { value: 'sentence', label: 'Sentence case' },
  { value: 'title', label: 'Title Case' },
  { value: 'lowercase', label: 'lowercase' },
  { value: 'upper', label: 'ALL CAPS' },
];

export const TEXT_CASE_TOOLBAR: { value: Exclude<TextCaseFormat, 'as_detected'>; label: string; title: string }[] = [
  { value: 'lowercase', label: 'abc', title: 'lowercase' },
  { value: 'sentence', label: 'Abc', title: 'Sentence case' },
  { value: 'title', label: 'Aa Bb', title: 'Title Case' },
  { value: 'upper', label: 'ABC', title: 'ALL CAPS' },
];

function sentenceCaseLine(line: string): string {
  const trimmed = line.trim();
  if (!trimmed) return trimmed;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
}

function titleCaseLine(line: string): string {
  return line
    .trim()
    .split(/([\s_-]+)/)
    .map(part => {
      if (/^[\s_-]+$/.test(part)) return part;
      if (!part) return part;
      return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
    })
    .join('');
}

function transformLine(line: string, format: Exclude<TextCaseFormat, 'as_detected'>): string {
  switch (format) {
    case 'lowercase':
      return line.toLowerCase();
    case 'upper':
      return line.toUpperCase();
    case 'sentence':
      return sentenceCaseLine(line);
    case 'title':
      return titleCaseLine(line);
  }
}

/** Apply a case format to text (handles multi-line descriptions). */
export function applyTextCase(text: string, format: TextCaseFormat): string {
  if (!text || format === 'as_detected') return text;

  return text
    .split(/\r?\n/)
    .map(line => transformLine(line, format))
    .join('\n');
}

/** Migrate legacy stored settings values. */
export function normalizeTextCaseFormat(value: unknown): TextCaseFormat {
  if (value === 'camel') return 'title';
  if (
    value === 'as_detected' ||
    value === 'lowercase' ||
    value === 'sentence' ||
    value === 'title' ||
    value === 'upper'
  ) {
    return value;
  }
  return 'as_detected';
}
// --- user settings ---

/** What part of the product to photograph during photo scan. */
export type PhotoCaptureTarget = 'upc' | 'label';

export type UserSettingKey =
  | 'photoCaptureTarget'
  | 'titleCase'
  | 'titleTemplate'
  | 'descriptionCase'
  | 'pricingMode'
  | 'percentBelow'
  | 'marketPriceSource';

/** Stored user settings. Null means the user has not saved a preference yet. */
export interface UserSettings {
  photoCaptureTarget: PhotoCaptureTarget | null;
  titleCase: TextCaseFormat | null;
  /** Template for prefilled listing titles, e.g. "Magic the Gathering: {item} — {type}". */
  titleTemplate: string | null;
  descriptionCase: TextCaseFormat | null;
  pricingMode: PricingMode | null;
  percentBelow: number | null;
  marketPricePreference: MarketPricePreference | null;
  ebayLocation: string | null;
  ebayPostalCode: string | null;
  ebayShippingProfile: string | null;
  ebayReturnProfile: string | null;
  ebayPaymentProfile: string | null;
}

/** Empty stored settings — all preferences unset. */
export const DEFAULT_USER_SETTINGS: UserSettings = {
  photoCaptureTarget: null,
  titleCase: null,
  titleTemplate: null,
  descriptionCase: null,
  pricingMode: null,
  percentBelow: null,
  marketPricePreference: null,
  ebayLocation: null,
  ebayPostalCode: null,
  ebayShippingProfile: null,
  ebayReturnProfile: null,
  ebayPaymentProfile: null,
};

/** App fallbacks used when a stored setting is null. */
export const USER_SETTINGS_FALLBACKS = {
  titleCase: 'as_detected' as TextCaseFormat,
  titleTemplate: DEFAULT_TITLE_TEMPLATE,
  descriptionCase: 'as_detected' as TextCaseFormat,
  pricingMode: 'market' as PricingMode,
  percentBelow: 10,
  // eBay comps by default: Amazon retail is frequently wrong for sealed MTG.
  marketPricePreference: 'ebay' as MarketPricePreference,
  // Values from the last successful eBay File Exchange upload.
  ebayLocation: 'Bellevue, WA',
  ebayPostalCode: '98008',
  ebayShippingProfile: 'shipping',
  ebayReturnProfile: 'returns',
  ebayPaymentProfile: 'payment',
};

export const MARKET_PRICE_PREFERENCE_OPTIONS: {
  value: MarketPricePreference;
  label: string;
  description: string;
}[] = [
  {
    value: 'ebay',
    label: 'eBay listings (recommended)',
    description:
      'Median asking price of comparable new, fixed-price eBay listings. Tracks the MTG secondary market much more closely than Amazon retail, which often shows a box price for a single pack.',
  },
  {
    value: 'amazon',
    label: 'Amazon retail',
    description: 'Always use the Amazon retail / Buy Box price as market reference when available.',
  },
  {
    value: 'upc',
    label: 'First UPC store offer',
    description:
      'Use the freshest shopping-info price from UPC Item DB (eBay, Walmart, etc.) as the default market price.',
  },
  {
    value: 'show_all',
    label: 'Show all (pick per item)',
    description:
      'Show eBay comps, Amazon, and every UPC store offer, then choose which one to use on each listing — including for % below market.',
  },
];

export const PHOTO_CAPTURE_TARGET_OPTIONS: {
  value: PhotoCaptureTarget;
  label: string;
  shortLabel: string;
  description: string;
  recommended?: boolean;
}[] = [
  {
    value: 'upc',
    label: 'UPC barcode',
    shortLabel: 'UPC label',
    description:
      'Photograph the barcode on the back or bottom of the box — the black-and-white lines with numbers underneath (e.g. 6 3025 123456). Most reliable for product lookup.',
    recommended: true,
  },
  {
    value: 'label',
    label: 'Product label (front)',
    shortLabel: 'Front label',
    description:
      'Photograph the front of the packaging. We read the stylized title and other label text with AI — great when a UPC is hard to reach.',
  },
];

export const PRICING_MODE_OPTIONS: { value: PricingMode; label: string }[] = [
  { value: 'market', label: 'Market price' },
  { value: 'percent_below', label: '% below market' },
  { value: 'manual', label: 'Manual price' },
];

export function normalizePhotoCaptureTarget(value: unknown): PhotoCaptureTarget | null {
  if (value === 'upc' || value === 'label') return value;
  return null;
}

export function normalizePricingMode(value: unknown): PricingMode | null {
  if (value === 'market' || value === 'percent_below' || value === 'manual') return value;
  return null;
}

export function normalizeMarketPricePreference(value: unknown): MarketPricePreference | null {
  if (value === 'amazon' || value === 'upc' || value === 'ebay' || value === 'show_all') {
    return value;
  }
  return null;
}

export function normalizePercentBelow(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = typeof value === 'number' ? value : parseInt(String(value), 10);
  if (!Number.isFinite(n)) return null;
  return Math.min(99, Math.max(1, n));
}

/**
 * A template with no usable token would blank out every title, so treat it as
 * unset and fall back to the default.
 */
export function normalizeTitleTemplate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!/\{(brand|set|item|type|quantity)\}/.test(trimmed)) return null;
  return trimmed.slice(0, 200);
}

function normalizeTextCaseFormatStored(value: unknown): TextCaseFormat | null {
  if (value == null || value === '') return null;
  return normalizeTextCaseFormat(value);
}

export function normalizeOptionalText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed || null;
}

type LegacyUserSettings = Partial<UserSettings> & {
  configuredDefaults?: Partial<Record<UserSettingKey, true>>;
  defaultPhotoCaptureTarget?: PhotoCaptureTarget | null;
  defaultTitleCase?: TextCaseFormat | null;
  defaultDescriptionCase?: TextCaseFormat | null;
  defaultPricingMode?: PricingMode | null;
  defaultPercentBelow?: number | null;
  defaultMarketPricePreference?: MarketPricePreference | null;
};

function readStoredField<T>(
  raw: LegacyUserSettings,
  key: keyof UserSettings,
  legacyKey: keyof LegacyUserSettings,
): T | null | undefined {
  if (raw[key] !== undefined) return raw[key] as T | null;
  return raw[legacyKey] as T | null | undefined;
}

function migrateFromConfiguredDefaults(raw: LegacyUserSettings): UserSettings {
  const configured = raw.configuredDefaults ?? {};
  return {
    photoCaptureTarget: configured.photoCaptureTarget
      ? normalizePhotoCaptureTarget(readStoredField(raw, 'photoCaptureTarget', 'defaultPhotoCaptureTarget'))
      : null,
    titleCase: configured.titleCase
      ? normalizeTextCaseFormatStored(readStoredField(raw, 'titleCase', 'defaultTitleCase'))
      : null,
    titleTemplate: configured.titleTemplate ? normalizeTitleTemplate(raw.titleTemplate) : null,
    descriptionCase: configured.descriptionCase
      ? normalizeTextCaseFormatStored(readStoredField(raw, 'descriptionCase', 'defaultDescriptionCase'))
      : null,
    pricingMode: configured.pricingMode
      ? normalizePricingMode(readStoredField(raw, 'pricingMode', 'defaultPricingMode'))
      : null,
    percentBelow: configured.percentBelow
      ? normalizePercentBelow(readStoredField(raw, 'percentBelow', 'defaultPercentBelow'))
      : null,
    marketPricePreference: configured.marketPriceSource
      ? normalizeMarketPricePreference(
          readStoredField(raw, 'marketPricePreference', 'defaultMarketPricePreference'),
        )
      : null,
    ebayLocation: normalizeOptionalText(raw.ebayLocation),
    ebayPostalCode: normalizeOptionalText(raw.ebayPostalCode),
    ebayShippingProfile: normalizeOptionalText(raw.ebayShippingProfile),
    ebayReturnProfile: normalizeOptionalText(raw.ebayReturnProfile),
    ebayPaymentProfile: normalizeOptionalText(raw.ebayPaymentProfile),
  };
}

export function loadUserSettings(raw: LegacyUserSettings | null | undefined): UserSettings {
  if (!raw) return DEFAULT_USER_SETTINGS;
  if (raw.configuredDefaults) return migrateFromConfiguredDefaults(raw);

  return {
    photoCaptureTarget: normalizePhotoCaptureTarget(
      readStoredField(raw, 'photoCaptureTarget', 'defaultPhotoCaptureTarget'),
    ),
    titleCase: normalizeTextCaseFormatStored(readStoredField(raw, 'titleCase', 'defaultTitleCase')),
    titleTemplate: normalizeTitleTemplate(raw.titleTemplate),
    descriptionCase: normalizeTextCaseFormatStored(
      readStoredField(raw, 'descriptionCase', 'defaultDescriptionCase'),
    ),
    pricingMode: normalizePricingMode(readStoredField(raw, 'pricingMode', 'defaultPricingMode')),
    percentBelow: normalizePercentBelow(readStoredField(raw, 'percentBelow', 'defaultPercentBelow')),
    marketPricePreference: normalizeMarketPricePreference(
      readStoredField(raw, 'marketPricePreference', 'defaultMarketPricePreference'),
    ),
    ebayLocation: normalizeOptionalText(raw.ebayLocation),
    ebayPostalCode: normalizeOptionalText(raw.ebayPostalCode),
    ebayShippingProfile: normalizeOptionalText(raw.ebayShippingProfile),
    ebayReturnProfile: normalizeOptionalText(raw.ebayReturnProfile),
    ebayPaymentProfile: normalizeOptionalText(raw.ebayPaymentProfile),
  };
}

export function resolveTitleCase(settings: UserSettings): TextCaseFormat {
  return settings.titleCase ?? USER_SETTINGS_FALLBACKS.titleCase;
}

export function resolveTitleTemplate(settings: UserSettings): string {
  return settings.titleTemplate ?? USER_SETTINGS_FALLBACKS.titleTemplate;
}

export function resolveDescriptionCase(settings: UserSettings): TextCaseFormat {
  return settings.descriptionCase ?? USER_SETTINGS_FALLBACKS.descriptionCase;
}

export function resolvePricingMode(settings: UserSettings): PricingMode {
  return settings.pricingMode ?? USER_SETTINGS_FALLBACKS.pricingMode;
}

export function resolvePercentBelow(settings: UserSettings): number {
  return settings.percentBelow ?? USER_SETTINGS_FALLBACKS.percentBelow;
}

export function resolveMarketPricePreference(settings: UserSettings): MarketPricePreference {
  return settings.marketPricePreference ?? USER_SETTINGS_FALLBACKS.marketPricePreference;
}

/** Seller fields for the eBay File Exchange export, with app fallbacks. */
export function resolveEbaySellerConfig(settings: UserSettings): EbaySellerConfig {
  return {
    location: settings.ebayLocation ?? USER_SETTINGS_FALLBACKS.ebayLocation,
    postalCode: settings.ebayPostalCode ?? USER_SETTINGS_FALLBACKS.ebayPostalCode,
    shippingProfile: settings.ebayShippingProfile ?? USER_SETTINGS_FALLBACKS.ebayShippingProfile,
    returnProfile: settings.ebayReturnProfile ?? USER_SETTINGS_FALLBACKS.ebayReturnProfile,
    paymentProfile: settings.ebayPaymentProfile ?? USER_SETTINGS_FALLBACKS.ebayPaymentProfile,
  };
}

export function isSettingConfigured(settings: UserSettings, key: UserSettingKey): boolean {
  switch (key) {
    case 'photoCaptureTarget':
      return settings.photoCaptureTarget != null;
    case 'titleCase':
      return settings.titleCase != null;
    case 'titleTemplate':
      return settings.titleTemplate != null;
    case 'descriptionCase':
      return settings.descriptionCase != null;
    case 'pricingMode':
      return settings.pricingMode != null;
    case 'percentBelow':
      return settings.percentBelow != null;
    case 'marketPriceSource':
      return settings.marketPricePreference != null;
  }
}

export function settingLabel(key: UserSettingKey): string {
  switch (key) {
    case 'photoCaptureTarget':
      return 'Photo type';
    case 'titleCase':
      return 'Title capitalization';
    case 'titleTemplate':
      return 'Title format';
    case 'descriptionCase':
      return 'Description capitalization';
    case 'pricingMode':
      return 'Pricing mode';
    case 'percentBelow':
      return 'Discount below market';
    case 'marketPriceSource':
      return 'Market price source';
  }
}

export function describePhotoCaptureTarget(target: PhotoCaptureTarget): string {
  return PHOTO_CAPTURE_TARGET_OPTIONS.find(o => o.value === target)?.label ?? target;
}

export function describeTextCaseFormat(format: TextCaseFormat): string {
  if (format === 'as_detected') return 'As detected';
  if (format === 'lowercase') return 'lowercase';
  if (format === 'sentence') return 'Sentence case';
  if (format === 'title') return 'Title Case';
  if (format === 'upper') return 'ALL CAPS';
  return format;
}

export function describePricingMode(mode: PricingMode, percentBelow?: number): string {
  if (mode === 'manual') return 'Manual price';
  if (mode === 'percent_below') {
    return `${percentBelow ?? USER_SETTINGS_FALLBACKS.percentBelow}% below market`;
  }
  return 'Market price';
}

export function describeMarketPricePreference(preference: MarketPricePreference): string {
  return MARKET_PRICE_PREFERENCE_OPTIONS.find(o => o.value === preference)?.label ?? preference;
}

export type { DefaultPricingDraft } from '../types';

/** Resolve pricing fields for a new listing, honoring user defaults and CSV price imports. */
export function resolveDefaultPricing(
  settings: UserSettings,
  draft: DefaultPricingDraft,
): { pricingMode: PricingMode; percentBelow: number; manualPrice: number } {
  const hasImportManualPrice = draft.manualPrice > 0;

  if (hasImportManualPrice) {
    return {
      pricingMode: 'manual',
      percentBelow: resolvePercentBelow(settings),
      manualPrice: draft.manualPrice,
    };
  }

  return {
    pricingMode: resolvePricingMode(settings),
    percentBelow: resolvePercentBelow(settings),
    manualPrice: 0,
  };
}
