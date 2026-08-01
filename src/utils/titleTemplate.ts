import { inferProductTypeFromText, packQuantityFromTitle } from './productType';

/**
 * Listing title templating.
 *
 * Matched Amazon titles are long and inconsistent ("Magic: The Gathering
 * Bloomburrow Play Booster Box | 36 Packs | ..."), so titles get rebuilt from
 * their parts into one house style. The result is always hand-editable.
 */

export const TITLE_TEMPLATE_TOKENS = [
  '{brand}',
  '{set}',
  '{item}',
  '{type}',
  '{quantity}',
] as const;

export type TitleTemplateToken = (typeof TITLE_TEMPLATE_TOKENS)[number];

export const DEFAULT_TITLE_TEMPLATE = 'Magic the Gathering: {item} — {type}';

export const DEFAULT_BRAND = 'Magic the Gathering';

export interface TitleTemplateTokens {
  brand?: string | null;
  set?: string | null;
  item?: string | null;
  type?: string | null;
  quantity?: number | string | null;
}

/** Brand phrasings stripped from {item} so the template controls the prefix. */
const BRAND_PREFIXES = [
  /^magic:?\s*the\s*gathering\s*[-–—:|]*\s*/i,
  /^mtg\s*[-–—:|]*\s*/i,
  /^wizards\s+of\s+the\s+coast\s*[-–—:|]*\s*/i,
];

/**
 * Separators that should collapse when the token between them is empty, so a
 * missing {type} does not leave "Bloomburrow —" with a dangling dash.
 */
const SEPARATORS = String.raw`\-–—:|,/`;

function stripBrand(text: string): string {
  let out = text.trim();
  for (const prefix of BRAND_PREFIXES) {
    out = out.replace(prefix, '').trim();
  }
  return out;
}

function tokenValue(
  token: TitleTemplateToken,
  tokens: TitleTemplateTokens,
): string {
  switch (token) {
    case '{brand}':
      return (tokens.brand ?? '').trim();
    case '{set}':
      return (tokens.set ?? '').trim();
    case '{item}':
      return (tokens.item ?? '').trim();
    case '{type}':
      return (tokens.type ?? '').trim();
    case '{quantity}': {
      const quantity = tokens.quantity;
      if (quantity == null || quantity === '') return '';
      return String(quantity).trim();
    }
  }
}

/**
 * Fill a template, dropping empty tokens and tidying the punctuation they leave
 * behind. Unknown `{...}` placeholders are removed rather than shown literally.
 */
export function applyTitleTemplate(
  template: string,
  tokens: TitleTemplateTokens,
): string {
  const pattern = /\{(brand|set|item|type|quantity)\}/g;
  let filled = template.replace(pattern, (_match, name: string) =>
    tokenValue(`{${name}}` as TitleTemplateToken, tokens),
  );

  // Drop any placeholder the user typed that we do not support.
  filled = filled.replace(/\{[a-z_]*\}/gi, '');

  return filled
    // Separator with nothing before it (leading dash from an empty first token).
    .replace(new RegExp(`^[\\s${SEPARATORS}]+`), '')
    // Separator with nothing after it.
    .replace(new RegExp(`[\\s${SEPARATORS}]+$`), '')
    // Two separators that collapsed together, e.g. "Foo — — Bar".
    .replace(new RegExp(`([${SEPARATORS}])\\s*[${SEPARATORS}]+`, 'g'), '$1')
    // Separator immediately before a closing paren, and empty parens.
    .replace(/\(\s*\)/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export interface TitleTokenSource {
  /** Matched product title, or the raw query when there is no match. */
  matchedTitle?: string | null;
  /** Set name from OCR parsing, when available. */
  setName?: string | null;
  /** Product type; inferred from the title when omitted. */
  productType?: string | null;
  brand?: string | null;
}

/**
 * Derive template tokens from a matched product.
 * `{item}` is the matched title with the brand prefix and the trailing product
 * type removed, so `{item} — {type}` does not repeat the type twice.
 */
export function buildTitleTokens(source: TitleTokenSource): TitleTemplateTokens {
  const matchedTitle = (source.matchedTitle ?? '').trim();
  const type = source.productType?.trim() || inferProductTypeFromText(matchedTitle) || null;
  const quantity = packQuantityFromTitle(matchedTitle);

  let item = stripBrand(matchedTitle);

  // Remove the type from {item} so the template owns where it appears.
  if (type) {
    const escaped = type.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`).replace(/\s+/g, String.raw`\s*`);
    item = item.replace(new RegExp(`[\\s${SEPARATORS}(]*\\b${escaped}\\b[\\s${SEPARATORS})]*`, 'i'), ' ');
  }

  item = item
    .replace(new RegExp(`[\\s${SEPARATORS}]+$`), '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return {
    brand: source.brand?.trim() || DEFAULT_BRAND,
    set: source.setName?.trim() || item || null,
    // Never return an empty item — a template of "{item}" must still say something.
    item: item || stripBrand(matchedTitle) || matchedTitle || null,
    type,
    quantity,
  };
}

/** Convenience: build tokens from a product/query and render the template. */
export function formatListingTitle(
  template: string,
  source: TitleTokenSource,
): string {
  const rendered = applyTitleTemplate(template, buildTitleTokens(source));
  // A template that renders to nothing is worse than the original title.
  return rendered || (source.matchedTitle ?? '').trim();
}

/** Sample used for the live preview next to the Settings template field. */
export const TITLE_TEMPLATE_PREVIEW_SOURCE: TitleTokenSource = {
  matchedTitle: 'Magic: The Gathering Bloomburrow Play Booster Pack',
  setName: 'Bloomburrow',
};

export function previewTitleTemplate(template: string): string {
  return formatListingTitle(template, TITLE_TEMPLATE_PREVIEW_SOURCE);
}
