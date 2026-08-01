'use client';

import { useState } from 'react';
import type { UserItemWithCatalog } from '@/types';
import { Modal } from '@/components/ui/Modal';
import { CSV_COLUMNS, buildCsvContent, downloadCsv } from '@/utils/csv';
import {
  buildEbayFileExchangeCsv,
  countExportableFileExchangeItems,
} from '@/utils/ebayFileExchange';
import { resolveEbaySellerConfig } from '@/utils/settings';
import { useUserSettings } from '@/contexts/UserSettingsContext';
import { isItemFoundWithCatalog } from '@/utils/items';

interface CsvExportModalProps {
  items: UserItemWithCatalog[];
  onClose: () => void;
  onExported?: (items: UserItemWithCatalog[]) => void;
}

const DEFAULT_COLUMNS = [
  'reference_id', 'name', 'brand', 'upc', 'sku', 'category', 'condition', 'quantity', 'list_price', 'image_url', 'notes',
];

type ExportFormat = 'generic' | 'ebay';

export function CsvExportModal({ items, onClose, onExported }: CsvExportModalProps) {
  const { settings } = useUserSettings();
  const [format, setFormat] = useState<ExportFormat>('generic');
  const [selectedIds, setSelectedIds] = useState<string[]>(DEFAULT_COLUMNS);
  const [headers, setHeaders] = useState<Record<string, string>>(() => {
    const h: Record<string, string> = {};
    for (const col of CSV_COLUMNS) h[col.id] = col.defaultHeader;
    return h;
  });

  const exportable = items.filter(isItemFoundWithCatalog);
  const seller = resolveEbaySellerConfig(settings);
  const ebayCount = countExportableFileExchangeItems(exportable);
  const exportCount = format === 'ebay' ? ebayCount : exportable.length;

  const toggleColumn = (id: string) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id],
    );
  };

  const moveColumn = (id: string, dir: -1 | 1) => {
    setSelectedIds(prev => {
      const idx = prev.indexOf(id);
      if (idx < 0) return prev;
      const next = [...prev];
      const swap = idx + dir;
      if (swap < 0 || swap >= next.length) return prev;
      [next[idx], next[swap]] = [next[swap]!, next[idx]!];
      return next;
    });
  };

  const skippedEbayCount = format === 'ebay' ? Math.max(0, exportable.length - ebayCount) : 0;

  const handleExport = () => {
    const date = new Date().toISOString().slice(0, 10);

    if (format === 'ebay') {
      if (ebayCount === 0) return;
      const { content, includedItems } = buildEbayFileExchangeCsv(exportable, seller);
      downloadCsv(content, `mtg_ebay_listing_${date}.csv`);
      onExported?.(includedItems);
    } else {
      if (selectedIds.length === 0) return;
      const content = buildCsvContent(exportable, { columnIds: selectedIds, headers });
      downloadCsv(content, `mtg_inventory_${date}.csv`);
      onExported?.(exportable);
    }

    onClose();
  };

  const exportDisabled =
    exportable.length === 0 ||
    (format === 'ebay' ? ebayCount === 0 : selectedIds.length === 0);

  return (
    <Modal
      wide
      title="Export CSV"
      subtitle={
        <>
          {format === 'ebay'
            ? 'Bulk-listing file for eBay Seller Hub (File Exchange template).'
            : 'Choose columns and rename headers for TCGPlayer or other marketplaces.'}
          {' '}
          {exportCount} item{exportCount !== 1 ? 's' : ''} will be exported.
          {skippedEbayCount > 0 && (
            <> {skippedEbayCount} item{skippedEbayCount !== 1 ? 's' : ''} without a price will be skipped and stay in Ready.</>
          )}
        </>
      }
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="btn-primary"
            disabled={exportDisabled}
            onClick={handleExport}
          >
            ↓ Download CSV ({exportCount} items)
          </button>
        </>
      }
    >
      <div className="csv-export-format-toggle" role="radiogroup" aria-label="Export format">
        <label className="csv-export-check">
          <input
            type="radio"
            name="csv-export-format"
            checked={format === 'generic'}
            onChange={() => setFormat('generic')}
          />
          <span>Generic CSV (custom columns)</span>
        </label>
        <label className="csv-export-check">
          <input
            type="radio"
            name="csv-export-format"
            checked={format === 'ebay'}
            onChange={() => setFormat('ebay')}
          />
          <span>eBay File Exchange (bulk upload)</span>
        </label>
      </div>

      {format === 'ebay' ? (
        <div className="csv-export-ebay-summary">
          <p>
            Produces the exact eBay File Exchange template for category 2552
            (CCG Sealed Packs): fixed-price GTC listings with condition, images,
            price, and quantity filled in per item.
          </p>
          <p>
            Package weight and dimensions are set automatically from the product
            type (booster pack, set booster, promo pack, box, …).
          </p>
          <ul className="text-muted-sm">
            <li><strong>Location:</strong> {seller.location} ({seller.postalCode})</li>
            <li><strong>Shipping policy:</strong> {seller.shippingProfile}</li>
            <li><strong>Return policy:</strong> {seller.returnProfile}</li>
            <li><strong>Payment policy:</strong> {seller.paymentProfile}</li>
          </ul>
          <p className="text-muted-sm">
            Change these in Settings → eBay listing defaults. Items without a
            resolvable price are skipped ({exportable.length - ebayCount} of{' '}
            {exportable.length} here).
          </p>
        </div>
      ) : (
        <div className="csv-export-layout">
          <div className="csv-export-available">
            <h3 className="csv-export-heading">Available columns</h3>
            <div className="csv-export-checklist">
              {CSV_COLUMNS.map(col => (
                <label key={col.id} className="csv-export-check">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(col.id)}
                    onChange={() => toggleColumn(col.id)}
                  />
                  <span>{col.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="csv-export-selected">
            <h3 className="csv-export-heading">Column order &amp; headers</h3>
            {selectedIds.length === 0 ? (
              <p className="text-muted">Select at least one column.</p>
            ) : (
              <div className="csv-export-header-list">
                {selectedIds.map((id, idx) => {
                  const col = CSV_COLUMNS.find(c => c.id === id);
                  if (!col) return null;
                  return (
                    <div key={id} className="csv-export-header-row">
                      <div className="csv-export-order-btns">
                        <button
                          type="button"
                          className="btn-icon btn-sm"
                          disabled={idx === 0}
                          onClick={() => moveColumn(id, -1)}
                          title="Move up"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="btn-icon btn-sm"
                          disabled={idx === selectedIds.length - 1}
                          onClick={() => moveColumn(id, 1)}
                          title="Move down"
                        >
                          ↓
                        </button>
                      </div>
                      <span className="csv-export-col-label">{col.label}</span>
                      <input
                        type="text"
                        className="detail-input"
                        value={headers[id] ?? col.defaultHeader}
                        onChange={e =>
                          setHeaders(prev => ({ ...prev, [id]: e.target.value }))
                        }
                        placeholder={col.defaultHeader}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
