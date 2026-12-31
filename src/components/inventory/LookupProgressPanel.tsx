'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { LookupQueueSnapshot, UserItemWithCatalog } from '@/types';
import { getAccessToken } from '@/lib/supabase/client';
import { listLookupJobsAction, setLookupQueuePausedAction } from '@/lib/inventory/actions';
import { getItemTitle } from '@/utils/items';
import { useToast } from '@/contexts/ToastContext';

export function LookupProgressPanel({ items, tools }: { items: UserItemWithCatalog[]; tools?: ReactNode }) {
  const [queue, setQueue] = useState<LookupQueueSnapshot>({ queued: [], recent: [], paused: false });
  const [pauseBusy, setPauseBusy] = useState(false);
  const toast = useToast();
  const queuedCount = useMemo(
    () => items.filter(item => item.lookupStatus === 'idle').length,
    [items],
  );
  const activeItems = useMemo(
    () => items.filter(item => item.lookupStatus === 'searching'),
    [items],
  );
  const resolvedCount = useMemo(
    () => items.filter(item => ['found', 'ambiguous', 'not_found', 'unavailable'].includes(item.lookupStatus)).length,
    [items],
  );

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    const refresh = async () => {
      try {
        const token = await getAccessToken();
        if (token) {
          const next = await listLookupJobsAction(token);
          if (!cancelled) setQueue(next);
        }
      } catch {
        // Item-level state still provides useful progress if the preview is unavailable.
      } finally {
        if (!cancelled) timer = setTimeout(refresh, 10_000);
      }
    };

    void refresh();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  const currentItem = activeItems[0];
  const hasRecentIssue = queue.recent.some(job => ['ambiguous', 'not_found', 'unavailable'].includes(job.status));
  const lookupSummary = queue.paused
    ? 'Paused'
    : queuedCount || activeItems.length
      ? `${queuedCount} queued · ${activeItems.length} active`
      : hasRecentIssue
        ? 'Recent results need attention'
        : 'Lookup tools';
  const recentLabel = (status: string) => {
    if (status === 'found') return 'Found';
    if (status === 'ambiguous') return 'Needs a match choice';
    if (status === 'not_found') return 'No result';
    return 'Provider unavailable';
  };

  const togglePaused = async () => {
    if (pauseBusy) return;
    setPauseBusy(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Not signed in');
      const nextPaused = !queue.paused;
      await setLookupQueuePausedAction(token, nextPaused);
      setQueue(current => ({ ...current, paused: nextPaused }));
      if (!nextPaused) window.dispatchEvent(new Event('lookup-queue-updated'));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update the lookup queue.');
    } finally {
      setPauseBusy(false);
    }
  };

  return (
    <details className="manage-lookup-details">
      <summary>
        <span>Background lookups</span>
        <span className={`manage-lookup-summary-state${queue.paused || hasRecentIssue ? ' has-attention' : ''}`}>{lookupSummary}</span>
      </summary>
    <section className="lookup-progress-panel organic-panel" aria-labelledby="lookup-progress-title">
      <div className="lookup-progress-heading">
        <div>
          <p className="eyebrow">Background lookups</p>
          <h2 id="lookup-progress-title">
            {currentItem ? `Searching ${getItemTitle(currentItem)}` : 'Lookup queue'}
          </h2>
        </div>
        <div className="lookup-progress-counts" aria-live="polite">
          <span>{queuedCount} queued</span>
          <span>{activeItems.length} active</span>
          <span>{resolvedCount} items with results</span>
          <button type="button" className="btn-ghost btn-sm" onClick={() => void togglePaused()} disabled={pauseBusy}>
            {queue.paused ? 'Resume lookups' : 'Pause after current item'}
          </button>
        </div>
      </div>

      {queue.queued.length > 0 && (
        <div className="lookup-progress-next">
          <span className="text-muted-sm">Next in queue</span>
          <ol>
            {queue.queued.slice(0, 3).map((job, index) => (
              <li key={job.id}>
                <span className="lookup-progress-position">{index + 1}</span>
                <span>{job.querySnapshot || 'Untitled item'}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {queue.recent.length > 0 && (
        <div className="lookup-progress-recent">
          <span className="text-muted-sm">Recent results</span>
          <ul>
            {queue.recent.slice(0, 3).map(job => (
              <li key={job.id}>
                <span>{job.querySnapshot || 'Untitled item'}</span>
                <span>{recentLabel(job.status)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
    {tools}
    </details>
  );
}
