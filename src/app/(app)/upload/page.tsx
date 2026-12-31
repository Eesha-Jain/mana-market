'use client';

import './page.css';

import { useEffect, useState, useRef, type DragEvent, type ChangeEvent, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useInventoryActions } from '@/contexts/InventoryContext';
import { useToast } from '@/contexts/ToastContext';
import { useUserSettings } from '@/contexts/UserSettingsContext';
import {
  parseTableRaw,
  applyColumnMappings,
  parseCSVFileRaw,
  defaultColumnMappings,
  isHeaderLikeCsvRow,
  type RawParsedTable,
  type ColumnMappingChoice,
} from '@/utils/csv';
import { getLookupFromRow, parseBulkLine } from '@/utils/search';
import type { CSVRow } from '@/types';
import { PhotoScanTab, type PhotoScanTabHandle } from '@/components/upload/PhotoScanTab';
import { ProductReviewFlow } from '@/components/review/ProductReviewFlow';
import { TabBar } from '@/components/ui/TabBar';
import { ManualEntryPanel } from '@/components/upload/ManualEntryPanel';
import { CsvImportPanel, type CsvPreviewRow } from '@/components/upload/CsvImportPanel';
import { UPLOAD_TABS, type UploadTabId } from '@/utils/review';
import { buildEntryDraft, type EntryReviewDraft } from '@/utils/review';
import { useEntryReviewQueue } from '@/hooks/useEntryReviewQueue';
import { resolvePercentBelow, resolvePricingMode } from '@/utils/settings';

function describeCsvRow(row: CSVRow): string {
  return Object.entries(row)
    .filter(([, value]) => typeof value === 'string' && value.trim())
    .map(([key, value]) => `${key}: ${value!.trim()}`)
    .join(' | ');
}

function buildPreview(rows: CSVRow[]): CsvPreviewRow[] {
  return rows
    .filter(r => !isHeaderLikeCsvRow(r))
    .map(r => {
      const { query, originalUpc, originalSku } = getLookupFromRow(r);
      const name = (r.name || '').trim();
      return {
        query,
        displayName: name || query,
        upc: originalUpc || (r.upc || '').trim(),
        sku: originalSku || '',
        quantity: r.quantity || '',
        condition: r.condition || '',
        notes: r.notes || '',
        price: r.price || '',
        originalInput: describeCsvRow(r),
      };
    })
    .filter(r => r.query.length > 0);
}

function previewRowToDraft(row: CsvPreviewRow): EntryReviewDraft {
  return buildEntryDraft({
    query: row.query,
    source: 'csv',
    originalInput: row.originalInput || undefined,
    originalUpc: row.upc || undefined,
    originalSku: row.sku || undefined,
    quantity: row.quantity ? parseInt(row.quantity, 10) || 1 : 1,
    condition: row.condition || undefined,
    notes: row.notes || undefined,
    price: row.price || undefined,
  });
}

export default function Page() {
  const { addItem, applyReviewToItem, removeItem } = useInventoryActions();
  const toast = useToast();
  const router = useRouter();
  const { settings } = useUserSettings();
  const draftPricing = {
    pricingMode: resolvePricingMode(settings),
    percentBelow: resolvePercentBelow(settings),
  };

  const {
    entryReviewActive,
    entryReviewData,
    entryLookupLoading,
    entrySavingRemaining,
    entryBootstrapping,
    entryBatchLabel,
    entryBatchProgress,
    remainingCount,
    currentDraft,
    entryIndex,
    draftImportProgress,
    startEntryReview,
    importEntriesAsDrafts,
    refreshCurrentEntryLookup,
    handleConfirmEntry,
    handleSkipEntry,
    handleExitSaveRemaining,
    handleCancelQueue,
    handleAbortBootstrapOrCancel,
    applyConditionToRemaining,
  } = useEntryReviewQueue({
    addItem,
    applyReviewToItem,
    removeItem,
    onError: msg => toast.error(msg),
    draftPricing,
  });

  const [activeTab, setActiveTab] = useState<UploadTabId>('bulk');
  const [manualInput, setManualInput] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [csvPreview, setCsvPreview] = useState<CsvPreviewRow[]>([]);
  const [pasteText, setPasteText] = useState('');
  const [hasBarcodes, setHasBarcodes] = useState(false);
  const [pendingImport, setPendingImport] = useState<RawParsedTable | null>(null);
  const [columnMappings, setColumnMappings] = useState<Record<string, ColumnMappingChoice>>({});
  const [importSourceLabel, setImportSourceLabel] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const photoTabRef = useRef<PhotoScanTabHandle>(null);

  useEffect(() => {
    const upc = new URLSearchParams(window.location.search).get('upc')?.trim();
    if (!upc) return;
    setManualInput(upc);
    setActiveTab('single');
  }, []);

  const importingDrafts = !!draftImportProgress;

  const handleReviewSingle = () => {
    const query = manualInput.trim();
    if (!query) return;
    startEntryReview([buildEntryDraft({ query, source: 'manual' })]);
    setManualInput('');
  };

  const bulkDraftsFromText = (): EntryReviewDraft[] => {
    const lines = bulkText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    return lines.map(line => {
      const { query, originalUpc, originalSku } = parseBulkLine(line);
      return buildEntryDraft({
        query,
        originalInput: line,
        originalUpc,
        originalSku,
        source: 'manual',
      });
    });
  };

  const handleReviewBulk = () => {
    const drafts = bulkDraftsFromText();
    if (!drafts.length) return;
    startEntryReview(drafts);
    setBulkText('');
  };

  const handleImportBulkAsDrafts = async () => {
    const drafts = bulkDraftsFromText();
    if (!drafts.length || importingDrafts) return;
    const { saved, failed, failedIndices } = await importEntriesAsDrafts(drafts);
    if (saved > 0) {
      const lines = bulkText.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
      setBulkText(failedIndices.map(index => lines[index]).filter(Boolean).join('\n'));
      toast.success(
        saved === 1
          ? 'Imported 1 item as draft. Online lookup will finish in the background.'
          : `Imported ${saved} items as drafts. Online lookups will finish in the background.`,
      );
      if (failed === 0) router.push('/manage');
    }
    if (failed > 0) {
      toast.error(`${failed} of ${drafts.length} items could not be imported.`);
    }
  };

  const applyRows = (rows: CSVRow[], source: string) => {
    setPendingImport(null);
    setColumnMappings({});
    setImportSourceLabel('');
    const preview = buildPreview(rows);
    if (!preview.length) {
      toast.error(
        `No valid rows found in ${source}. ` +
        'Make sure there is a header row with at least a "Name" or "SKU" column.',
      );
      return;
    }
    setHasBarcodes(preview.some(r => r.upc || r.sku));
    setCsvPreview(preview);
  };

  const handleParsedTable = (parsed: RawParsedTable | null, source: string) => {
    setCsvPreview([]);

    if (!parsed || !parsed.rawRows.length) {
      setPendingImport(null);
      setColumnMappings({});
      setImportSourceLabel('');
      toast.error(
        `No valid rows found in ${source}. ` +
        'Make sure there is a header row with at least a "Name" or "SKU" column.',
      );
      return;
    }

    if (parsed.unrecognizedHeaders.length > 0) {
      setPendingImport(parsed);
      setColumnMappings(defaultColumnMappings(parsed.unrecognizedHeaders));
      setImportSourceLabel(source);
      return;
    }

    applyRows(applyColumnMappings(parsed, {}), source);
  };

  const handleConfirmColumnMappings = () => {
    if (!pendingImport) return;
    applyRows(applyColumnMappings(pendingImport, columnMappings), importSourceLabel || 'import');
  };

  const handleCancelColumnMappings = () => {
    setPendingImport(null);
    setColumnMappings({});
    setImportSourceLabel('');
  };

  const handleColumnMappingChange = (header: string, choice: ColumnMappingChoice) => {
    setColumnMappings(prev => ({ ...prev, [header]: choice }));
  };

  const processFile = async (file: File) => {
    if (!file.name.match(/\.(csv|txt|tsv)$/i)) {
      toast.error('Please upload a .csv, .tsv, or .txt file.');
      return;
    }
    try {
      handleParsedTable(await parseCSVFileRaw(file), `"${file.name}"`);
    } catch {
      toast.error('Failed to parse the file. Is it a valid CSV/TSV?');
    }
  };

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) processFile(file);
  };

  const handlePasteTextChange = (value: string) => {
    setPasteText(value);
    if (!value.trim()) {
      setCsvPreview([]);
      setPendingImport(null);
      setColumnMappings({});
    }
  };

  const handleParsePaste = () => {
    if (!pasteText.trim()) return;
    handleParsedTable(parseTableRaw(pasteText), 'pasted text');
  };

  const handleReviewCSV = () => {
    if (!csvPreview.length) return;
    startEntryReview(csvPreview.map(previewRowToDraft));
    setCsvPreview([]);
    setPasteText('');
    toast.success('Creating drafts and opening review…');
  };

  const handleImportCsvAsDrafts = async () => {
    if (!csvPreview.length || importingDrafts) return;
    const drafts = csvPreview.map(previewRowToDraft);
    const { saved, failed, failedIndices } = await importEntriesAsDrafts(drafts);
    if (saved > 0) {
      setCsvPreview(failedIndices.map(index => csvPreview[index]!).filter(Boolean));
      setPasteText('');
      toast.success(
        saved === 1
          ? 'Imported 1 item as draft. Online lookup will finish in the background.'
          : `Imported ${saved} items as drafts. Online lookups will finish in the background.`,
      );
      if (failed === 0) router.push('/manage');
    }
    if (failed > 0) {
      toast.error(`${failed} of ${drafts.length} items could not be imported.`);
    }
  };

  const handleExitBatch = async () => {
    try {
      const saved = await handleExitSaveRemaining();
      if (saved > 0) {
        toast.success(
          saved === 1
            ? 'Saved 1 remaining item as Draft — continue in Manage.'
            : `Saved ${saved} remaining items as Draft — continue in Manage.`,
        );
        router.push('/manage');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save remaining items');
    }
  };

  const isBulkReview = Boolean(entryBatchProgress);

  const clearPreview = () => {
    setCsvPreview([]);
    setPasteText('');
    setPendingImport(null);
    setColumnMappings({});
    setImportSourceLabel('');
  };

  const switchTab = (tab: UploadTabId) => {
    if (entryReviewActive || importingDrafts) return;
    if (
      activeTab === 'photo' &&
      tab !== 'photo' &&
      photoTabRef.current?.hasPendingWork()
    ) {
      const leave = window.confirm(
        'You have a photo scan in progress. Leave the Photo tab anyway?',
      );
      if (!leave) return;
    }
    setActiveTab(tab);
  };

  const bulkLineCount = bulkText.trim().split(/\r?\n/).filter(Boolean).length;

  const tabPanels: Record<UploadTabId, ReactNode> = {
    single: (
      <ManualEntryPanel
        mode="single"
        value={manualInput}
        onChange={setManualInput}
        onSubmit={handleReviewSingle}
        disabled={entryReviewActive || importingDrafts}
      />
    ),
    bulk: (
      <ManualEntryPanel
        mode="bulk"
        value={bulkText}
        onChange={setBulkText}
        onSubmit={handleReviewBulk}
        lineCount={bulkLineCount}
        disabled={entryReviewActive}
        onImportAsDrafts={handleImportBulkAsDrafts}
        importingDrafts={importingDrafts}
      />
    ),
    csv: (
      <CsvImportPanel
        pendingImport={pendingImport}
        columnMappings={columnMappings}
        csvPreview={csvPreview}
        hasBarcodes={hasBarcodes}
        pasteText={pasteText}
        isDragging={isDragging}
        entryReviewActive={entryReviewActive}
        fileInputRef={fileInputRef}
        onMappingChange={handleColumnMappingChange}
        onConfirmMappings={handleConfirmColumnMappings}
        onCancelMappings={handleCancelColumnMappings}
        onClearPreview={clearPreview}
        onReviewCsv={handleReviewCSV}
        onImportAsDrafts={handleImportCsvAsDrafts}
        importingDrafts={importingDrafts}
        onPasteTextChange={handlePasteTextChange}
        onParsePaste={handleParsePaste}
        onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onFileInput={handleFileInput}
      />
    ),
    photo: <PhotoScanTab ref={photoTabRef} />,
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Upload Items</h1>
          <p className="page-subtitle">
            Add products by name, SKU, or UPC — paste from a spreadsheet, upload in bulk, or scan with your camera.
            Prefer Import as drafts for large batches, then finish pricing in Manage.
          </p>
        </div>
        <button type="button" className="btn-secondary" onClick={() => router.push('/manage')}>
          Go to Manage →
        </button>
      </div>

      <div className="upload-card organic-panel">
        <TabBar
          tabs={UPLOAD_TABS}
          active={activeTab}
          onChange={switchTab}
          disabled={entryReviewActive || importingDrafts}
        />
        {UPLOAD_TABS.map(({ id: tabId }) => (
          <div
            key={tabId}
            className={tabId === activeTab ? undefined : 'tab-panel--hidden'}
            hidden={tabId !== activeTab}
            aria-hidden={tabId !== activeTab}
          >
            {tabPanels[tabId]}
          </div>
        ))}
      </div>

      {draftImportProgress && (
        <div className="draft-import-banner" role="status" aria-live="polite">
          <div className="spinner" />
          <span>
            Importing drafts… {draftImportProgress.done} of {draftImportProgress.total}
          </span>
        </div>
      )}

      {(entryReviewActive || entrySavingRemaining) && (
        <ProductReviewFlow
          key={`entry-${entryIndex}-${currentDraft?.query ?? ''}-${currentDraft?.originalUpc ?? ''}-${currentDraft?.originalSku ?? ''}`}
          data={entrySavingRemaining || entryBootstrapping ? null : entryReviewData}
          loading={entryLookupLoading || entrySavingRemaining || entryBootstrapping}
          loadingMessage={
            entryBootstrapping
              ? 'Creating draft items…'
              : entrySavingRemaining
                ? `Saving ${remainingCount} remaining item${remainingCount !== 1 ? 's' : ''} to Drafts…`
                : `Looking up ${currentDraft?.query ?? 'product'}…`
          }
          onConfirm={handleConfirmEntry}
          onRefreshLookup={
            entrySavingRemaining || entryBootstrapping ? undefined : refreshCurrentEntryLookup
          }
          onClose={
            entryBootstrapping
              ? handleAbortBootstrapOrCancel
              : entrySavingRemaining
                ? () => undefined
                : isBulkReview
                  ? handleExitBatch
                  : handleCancelQueue
          }
          onCancelBatch={entryBootstrapping ? handleAbortBootstrapOrCancel : undefined}
          onSkip={isBulkReview && !entrySavingRemaining && !entryBootstrapping ? handleSkipEntry : undefined}
          onExitToReview={isBulkReview && !entrySavingRemaining && !entryBootstrapping ? handleExitBatch : undefined}
          queuedItemCount={isBulkReview ? remainingCount : 0}
          batchProgress={entryBatchProgress}
          batchLabel={entryBatchLabel}
          onApplyConditionToRemaining={
            isBulkReview && !entrySavingRemaining && !entryBootstrapping
              ? applyConditionToRemaining
              : undefined
          }
          dangerous
        />
      )}
    </div>
  );
}
