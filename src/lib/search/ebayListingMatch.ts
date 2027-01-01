export interface EbayListingMatch<T> {
  candidate: T;
  match: {
    score: number;
    typeConflict: 'none' | 'subtype' | 'unit';
    quantityConflict: boolean;
  };
}

export function filterComparableEbayListings<T>(ranked: EbayListingMatch<T>[]): T[] {
  return ranked
    .filter(entry => entry.match.score >= 0.4 && entry.match.typeConflict === 'none' && !entry.match.quantityConflict)
    .map(entry => entry.candidate);
}
