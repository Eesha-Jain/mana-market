export function buildEbayBrowseSearchParams(input: {
  query: string;
  categoryId?: string;
  limit: number;
  gtin?: string | null;
}): URLSearchParams {
  const params = new URLSearchParams({
    q: input.query,
    filter: 'conditions:{NEW},buyingOptions:{FIXED_PRICE}',
    limit: String(input.limit),
  });
  if (input.categoryId) params.set('category_ids', input.categoryId);
  const gtin = input.gtin?.replace(/\D/g, '');
  if (gtin && /^\d{8,14}$/.test(gtin)) params.set('gtin', gtin);
  return params;
}
