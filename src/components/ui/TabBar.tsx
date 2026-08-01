'use client';

import { useRef, type KeyboardEvent, type ReactNode } from 'react';

export interface TabDefinition<T extends string> {
  id: T;
  label: string;
  /** Optional count shown as a compact badge on the tab. */
  count?: number;
  /** Optional decorative icon (aria-hidden at render). */
  icon?: ReactNode;
}

interface TabBarProps<T extends string> {
  tabs: readonly TabDefinition<T>[];
  active: T;
  onChange: (id: T) => void;
  disabled?: boolean;
  className?: string;
}

export function TabBar<T extends string>({
  tabs,
  active,
  onChange,
  disabled = false,
  className = 'tab-bar',
}: TabBarProps<T>) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const focusTab = (index: number) => {
    const el = tabRefs.current[index];
    el?.focus();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (disabled || tabs.length === 0) return;

    let nextIndex: number | null = null;
    if (e.key === 'ArrowRight') {
      nextIndex = (index + 1) % tabs.length;
    } else if (e.key === 'ArrowLeft') {
      nextIndex = (index - 1 + tabs.length) % tabs.length;
    } else if (e.key === 'Home') {
      nextIndex = 0;
    } else if (e.key === 'End') {
      nextIndex = tabs.length - 1;
    }

    if (nextIndex === null) return;
    const nextTab = tabs[nextIndex];
    if (!nextTab) return;
    e.preventDefault();
    onChange(nextTab.id);
    focusTab(nextIndex);
  };

  return (
    <div className={className} role="tablist">
      {tabs.map((tab, index) => (
        <button
          key={tab.id}
          ref={el => {
            tabRefs.current[index] = el;
          }}
          type="button"
          role="tab"
          id={`tab-${tab.id}`}
          aria-controls={`tabpanel-${tab.id}`}
          aria-selected={active === tab.id}
          aria-label={
            typeof tab.count === 'number' ? `${tab.label}, ${tab.count}` : undefined
          }
          tabIndex={active === tab.id ? 0 : -1}
          className={`tab-btn${active === tab.id ? ' active' : ''}`}
          onClick={() => onChange(tab.id)}
          onKeyDown={e => handleKeyDown(e, index)}
          disabled={disabled}
        >
          {tab.icon ? (
            <span className="tab-btn-icon" aria-hidden="true">
              {tab.icon}
            </span>
          ) : null}
          <span className="tab-btn-label">{tab.label}</span>
          {typeof tab.count === 'number' ? (
            <span className="tab-btn-count">{tab.count}</span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
