import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { UserSettings } from '@/utils/settings';
import { loadUserSettings } from '@/utils/settings';

function assertNoError(error: { message?: string } | null, operation: string): void {
  if (error) {
    console.error(`[supabase] ${operation}`, error);
    throw new Error(error.message || `Failed to ${operation}`);
  }
}

const USER_SETTINGS_COLUMNS =
  'photo_capture_target, title_case, title_template, description_case, pricing_mode, percent_below, market_price_preference, ebay_location, ebay_postal_code, ebay_shipping_profile, ebay_return_profile, ebay_payment_profile' as const;

interface UserSettingsRow {
  photo_capture_target: UserSettings['photoCaptureTarget'];
  title_case: UserSettings['titleCase'];
  title_template: UserSettings['titleTemplate'];
  description_case: UserSettings['descriptionCase'];
  pricing_mode: UserSettings['pricingMode'];
  percent_below: UserSettings['percentBelow'];
  market_price_preference: UserSettings['marketPricePreference'];
  ebay_location: UserSettings['ebayLocation'];
  ebay_postal_code: UserSettings['ebayPostalCode'];
  ebay_shipping_profile: UserSettings['ebayShippingProfile'];
  ebay_return_profile: UserSettings['ebayReturnProfile'];
  ebay_payment_profile: UserSettings['ebayPaymentProfile'];
}

function rowToUserSettings(row: UserSettingsRow): UserSettings {
  return loadUserSettings({
    photoCaptureTarget: row.photo_capture_target,
    titleCase: row.title_case,
    titleTemplate: row.title_template,
    descriptionCase: row.description_case,
    pricingMode: row.pricing_mode,
    percentBelow: row.percent_below,
    marketPricePreference: row.market_price_preference,
    ebayLocation: row.ebay_location,
    ebayPostalCode: row.ebay_postal_code,
    ebayShippingProfile: row.ebay_shipping_profile,
    ebayReturnProfile: row.ebay_return_profile,
    ebayPaymentProfile: row.ebay_payment_profile,
  });
}

function userSettingsToRow(settings: UserSettings): UserSettingsRow {
  return {
    photo_capture_target: settings.photoCaptureTarget,
    title_case: settings.titleCase,
    title_template: settings.titleTemplate,
    description_case: settings.descriptionCase,
    pricing_mode: settings.pricingMode,
    percent_below: settings.percentBelow,
    market_price_preference: settings.marketPricePreference,
    ebay_location: settings.ebayLocation,
    ebay_postal_code: settings.ebayPostalCode,
    ebay_shipping_profile: settings.ebayShippingProfile,
    ebay_return_profile: settings.ebayReturnProfile,
    ebay_payment_profile: settings.ebayPaymentProfile,
  };
}

export async function fetchUserSettings(
  supabase: SupabaseClient,
  userId: string,
): Promise<UserSettings | null> {
  const { data, error } = await supabase
    .from('user_settings')
    .select(USER_SETTINGS_COLUMNS)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    console.error('[supabase] fetchUserSettings', error);
    throw error;
  }

  if (!data) return null;
  return rowToUserSettings(data as UserSettingsRow);
}

export async function saveUserSettings(
  supabase: SupabaseClient,
  userId: string,
  settings: UserSettings,
): Promise<void> {
  const { error } = await supabase.from('user_settings').upsert({
    user_id: userId,
    ...userSettingsToRow(settings),
  });

  assertNoError(error, 'save settings');
}
