'use client';

import type { ItemSource, UserItemWithCatalog } from '@/types';
import { getDetectedTitle } from '@/utils/items';
import { FileSpreadsheet, FileText, ScanText } from 'lucide-react';

const SOURCE_LABELS: Record<ItemSource, string> = {
  manual: 'Typed in',
  csv: 'Spreadsheet import',
  photo: 'Photo scan',
};

const RAW_TEXT_LABELS: Record<ItemSource, string> = {
  manual: 'What you typed',
  csv: 'The row you imported',
  photo: 'Text read off the photo',
};

interface OriginalInputDetailsProps {
  source: ItemSource;
  /** Verbatim text the user typed / imported / OCR'd. */
  rawText?: string | null;
  /** Parsed search text sent to the lookup. */
  query: string;
  upc?: string | null;
  sku?: string | null;
  notes?: string | null;
  /** Title of the product the lookup matched, if any. */
  matchedTitle?: string | null;
  /** Title actually prefilled into the form, for side-by-side comparison. */
  detectedTitle?: string | null;
  /** Expanded on mount — used when the lookup is ambiguous or found nothing. */
  defaultOpen?: boolean;
  /** Shown at the top when the match needs a closer look. */
  warning?: string;
  compactTrigger?: boolean;
  expanded?: boolean;
}

function OriginalInputDetails({
  source,
  rawText,
  query,
  upc,
  sku,
  notes,
  matchedTitle,
  detectedTitle,
  defaultOpen = false,
  warning,
  compactTrigger = false,
  expanded = false,
}: OriginalInputDetailsProps) {
  const trimmedRaw = rawText?.trim();
  const trimmedNotes = notes?.trim();
  const trimmedMatch = matchedTitle?.trim();

  const summary = (
    <>
        {compactTrigger ? (
          <>
            {source === 'csv' ? <FileSpreadsheet size={18} aria-hidden="true" /> : source === 'photo' ? <ScanText size={18} aria-hidden="true" /> : <FileText size={18} aria-hidden="true" />}
            <span className="sr-only">View {source === 'csv' ? 'original spreadsheet row' : source === 'photo' ? 'original scanned text' : 'original entry'}</span>
          </>
        ) : (
          <>
            <span className="item-detail-section-title">Original text</span>
            <span className="badge badge--gray">{SOURCE_LABELS[source]}</span>
          </>
        )}
    </>
  );
  const body = expanded ? (
      <div className="original-input-body original-input-body--compact">
        {warning && <p className="original-input-warning">{warning}</p>}
        <pre className="original-input-raw">{trimmedRaw || query || 'No source text saved'}</pre>
        {trimmedRaw && query && query !== trimmedRaw && (
          <p className="original-input-meta"><strong>Search:</strong> {query}</p>
        )}
        {(upc?.trim() || sku?.trim() || trimmedNotes) && (
          <p className="original-input-meta">
            {[
              upc?.trim() ? `UPC ${upc.trim()}` : '',
              sku?.trim() ? `SKU ${sku.trim()}` : '',
              trimmedNotes ? `Note: ${trimmedNotes}` : '',
            ].filter(Boolean).join(' · ')}
          </p>
        )}
      </div>
  ) : (
      <div className="original-input-body">
        {warning && <p className="original-input-warning">{warning}</p>}

        <div>
          {trimmedRaw ? (
            <>
              <p className="original-input-label">{RAW_TEXT_LABELS[source]}</p>
              <pre className="original-input-raw">{trimmedRaw}</pre>
            </>
          ) : (
            <>
              <p className="original-input-label">Search query</p>
              <pre className="original-input-raw">{query}</pre>
              <p className="text-muted-sm">
                Original text is unavailable for this older item; this is the saved search query.
              </p>
            </>
          )}
        </div>

        <div>
          <p className="original-input-label">Search details</p>
          <dl className="detail-dl">
            {trimmedRaw && <><dt>Search query</dt><dd>{query || '—'}</dd></>}
            <dt>UPC</dt>
            <dd>{upc?.trim() || '—'}</dd>
            <dt>SKU</dt>
            <dd>{sku?.trim() || '—'}</dd>
            {trimmedNotes && (
              <>
                <dt>Import notes</dt>
                <dd>{trimmedNotes}</dd>
              </>
            )}
          </dl>
        </div>

        <div>
          <p className="original-input-label">Product match</p>
          {trimmedMatch ? (
            <dl className="detail-dl">
              <dt>Matched title</dt>
              <dd>{trimmedMatch}</dd>
              {detectedTitle && detectedTitle !== trimmedMatch && (
                <>
                  <dt>Detected title</dt>
                  <dd>{detectedTitle}</dd>
                </>
              )}
            </dl>
          ) : (
            <p className="text-muted-sm">
              No online match was saved — the fields below started from your own text.
            </p>
          )}
        </div>
      </div>
  );

  if (expanded) {
    return <section className="original-input-panel original-input-panel--expanded">
      <div className="original-input-summary">{summary}</div>
      {body}
    </section>;
  }

  return (
    <details className="original-input-panel" open={defaultOpen}>
      <summary
        className={`original-input-summary${compactTrigger ? ' original-input-summary--icon' : ''}`}
        aria-label={compactTrigger ? `View ${source === 'csv' ? 'original spreadsheet row' : source === 'photo' ? 'original scanned text' : 'original entry'}` : undefined}
        title={compactTrigger ? `View ${source === 'csv' ? 'original spreadsheet row' : source === 'photo' ? 'original scanned text' : 'original entry'}` : undefined}
      >{summary}</summary>
      {body}
    </details>
  );
}

export function OriginalInputPanel({
  item,
  defaultOpen = false,
  warning,
  compactTrigger,
  expanded,
}: {
  item: UserItemWithCatalog;
  defaultOpen?: boolean;
  warning?: string;
  compactTrigger?: boolean;
  expanded?: boolean;
}) {
  return (
    <OriginalInputDetails
      source={item.source}
      rawText={item.originalInput}
      query={item.query}
      upc={item.originalUpc}
      sku={item.originalSku}
      notes={item.notes}
      matchedTitle={item.catalog?.title}
      detectedTitle={getDetectedTitle(item)}
      defaultOpen={defaultOpen}
      warning={warning}
      compactTrigger={compactTrigger}
      expanded={expanded}
    />
  );
}

export interface ReviewOriginalInputPanelProps {
  source: ItemSource;
  rawText?: string | null;
  query: string;
  upc?: string | null;
  sku?: string | null;
  notes?: string | null;
  matchedTitle?: string | null;
  /** Expand and warn when there is no confident match to compare against. */
  matchUncertain?: boolean;
  uncertainReason?: string;
}

/**
 * Same panel during review, before the item exists. Expanded by default when the
 * lookup was ambiguous or found nothing, since that is when you need to compare
 * the match against what you actually entered.
 */
export function ReviewOriginalInputPanel({
  source,
  rawText,
  query,
  upc,
  sku,
  notes,
  matchedTitle,
  matchUncertain = false,
  uncertainReason,
}: ReviewOriginalInputPanelProps) {
  return (
    <OriginalInputDetails
      source={source}
      rawText={rawText}
      query={query}
      upc={upc}
      sku={sku}
      notes={notes}
      matchedTitle={matchedTitle}
      defaultOpen={matchUncertain}
      warning={
        matchUncertain
          ? uncertainReason ??
            'We could not confirm this match — compare it against your input below before saving.'
          : undefined
      }
    />
  );
}
