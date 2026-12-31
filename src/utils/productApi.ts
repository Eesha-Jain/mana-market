// Compatibility entry point for older imports. Search behavior and display
// helpers are implemented once in utils/search.ts.
export {
  formatPrice,
  formatPriceRange,
  getMarketPriceSourceLabel,
  getProductMarketPrice,
  searchProduct,
} from './search';
export type { BackendSearchResult, SearchProductOptions } from './search';
