/**
 * Price aggregation shared by every market-price source.
 *
 * Sealed MTG comps are noisy: a single mispriced box listing next to a dozen
 * single-pack listings will drag a mean far away from what the item is worth.
 * Everything here is median-based with outlier trimming so one bad row cannot
 * move the number much.
 */

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return round2(sorted[mid]!);
  return round2((sorted[mid - 1]! + sorted[mid]!) / 2);
}

function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const low = Math.floor(pos);
  const high = Math.ceil(pos);
  if (low === high) return sorted[low]!;
  return sorted[low]! + (sorted[high]! - sorted[low]!) * (pos - low);
}

/**
 * Drop prices outside 1.5x the interquartile range. Needs at least 4 values to
 * mean anything, so smaller samples are returned untouched.
 */
export function trimOutliers(values: number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length < 4) return sorted;

  const q1 = quantile(sorted, 0.25);
  const q3 = quantile(sorted, 0.75);
  const iqr = q3 - q1;
  if (iqr <= 0) return sorted;

  const low = q1 - 1.5 * iqr;
  const high = q3 + 1.5 * iqr;
  const kept = sorted.filter(v => v >= low && v <= high);
  return kept.length ? kept : sorted;
}

export interface PriceSummary {
  /** Median of the trimmed sample — the number to price against. */
  price: number;
  low: number;
  high: number;
  /** How many prices survived trimming. */
  count: number;
  /** How many prices were discarded as outliers. */
  trimmed: number;
}

/** Median + range of a price sample, after discarding outliers. */
export function summarizePrices(values: number[]): PriceSummary | null {
  const usable = values.filter(v => Number.isFinite(v) && v > 0);
  if (!usable.length) return null;

  const kept = trimOutliers(usable);
  const price = median(kept);
  if (price == null) return null;

  return {
    price,
    low: round2(Math.min(...kept)),
    high: round2(Math.max(...kept)),
    count: kept.length,
    trimmed: usable.length - kept.length,
  };
}
