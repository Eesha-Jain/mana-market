'use client';

import { LayoutGrid, List } from 'lucide-react';

export type InventoryViewMode = 'table' | 'cards';

interface InventoryViewToggleProps {
  value: InventoryViewMode;
  onChange: (mode: InventoryViewMode) => void;
}

export function InventoryViewToggle({ value, onChange }: InventoryViewToggleProps) {
  return (
    <div className="view-toggle" role="group" aria-label="View mode">
      <button
        type="button"
        className={`view-toggle-btn${value === 'table' ? ' active' : ''}`}
        aria-pressed={value === 'table'}
        onClick={() => onChange('table')}
      >
        <List size={15} aria-hidden="true" /> List
      </button>
      <button
        type="button"
        className={`view-toggle-btn${value === 'cards' ? ' active' : ''}`}
        aria-pressed={value === 'cards'}
        onClick={() => onChange('cards')}
      >
        <LayoutGrid size={15} aria-hidden="true" /> Cards
      </button>
    </div>
  );
}
