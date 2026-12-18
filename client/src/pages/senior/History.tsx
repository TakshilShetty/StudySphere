import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { History, ShieldCheck, XCircle, AlertTriangle } from 'lucide-react';
import { api } from '@/lib/api';
import type { Pagination, VerificationRecord } from '@/lib/types';
import { Page, PageHeader, EmptyState, Skeleton, Badge, Button, Alert } from '@/components/ui';
import { ErrorState } from '@/pages/Status';
import { formatDate, pluralize } from '@/lib/utils';

const ICONS: Record<string, { Icon: typeof ShieldCheck; tone: 'verified' | 'warn' | 'danger' | 'neutral' }> = {
  verified: { Icon: ShieldCheck, tone: 'verified' },
  changes_requested: { Icon: AlertTriangle, tone: 'warn' },
  rejected: { Icon: XCircle, tone: 'danger' },
};

/** Every decision this reviewer has made. The record is append-only. */
export function SeniorHistoryPage() {
  const [params, setParams] = useSearchParams();
  const page = Number(params.get('page')) || 1;

  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['senior-history', page],
    queryFn: () => api.get<{ records: VerificationRecord[]; pagination: Pagination }>(`/senior/history?page=${page}`),
  });

  if (error) return <Page><ErrorState error={error} onRetry={refetch} /></Page>;

  return (
    <Page>
      <PageHeader title="My decisions" description="Everything you have verified, rejected or sent back." />

      {isPending && <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}</div>}

      {data && data.records.length === 0 && (
        <EmptyState icon={<History className="h-8 w-8" />} title="No decisions yet" description="Once you review a submission it will be listed here permanently." />
      )}

      {data && data.records.length > 0 && (
        <>
          <p className="mb-3 text-sm text-ink-muted">{pluralize(data.pagination.total, 'decision')}</p>
          <ul className="overflow-hidden rounded-lg border-1.5 border-line-strong shadow-card">
            {data.records.map((record, index) => {
              const entry = ICONS[record.action] || { Icon: History, tone: 'neutral' as const };
              const { Icon } = entry;
              return (
                <li key={record.id} className={index > 0 ? 'border-t border-line' : undefined}>
                  <div className="flex items-start gap-3 bg-surface px-4 py-3">
                    <Icon
                      className={
                        entry.tone === 'verified' ? 'mt-0.5 h-4 w-4 shrink-0 text-verified'
                          : entry.tone === 'warn' ? 'mt-0.5 h-4 w-4 shrink-0 text-warn'
                          : entry.tone === 'danger' ? 'mt-0.5 h-4 w-4 shrink-0 text-danger'
                          : 'mt-0.5 h-4 w-4 shrink-0 text-ink-faint'
                      }
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 break-words text-sm font-medium text-ink">{record.materialTitle}</span>
                        <Badge tone={entry.tone} className="capitalize">{record.action.replace(/_/g, ' ')}</Badge>
                        <Badge tone="neutral">Revision {record.revision}</Badge>
                      </p>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {record.subjectName}{record.unitNumber ? ` · Unit ${record.unitNumber}` : ''} · {formatDate(record.createdAt)}
                      </p>
                      {record.comment && <p className="mt-1 text-xs italic text-ink-muted">“{record.comment}”</p>}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          {data.pagination.pages > 1 && (
            <nav className="mt-6 flex items-center justify-center gap-2" aria-label="Pagination">
              <Button variant="secondary" size="sm" disabled={page <= 1}
                onClick={() => { const next = new URLSearchParams(params); next.set('page', String(page - 1)); setParams(next); }}>Previous</Button>
              <span className="text-sm text-ink-muted">Page {data.pagination.page} of {data.pagination.pages}</span>
              <Button variant="secondary" size="sm" disabled={page >= data.pagination.pages}
                onClick={() => { const next = new URLSearchParams(params); next.set('page', String(page + 1)); setParams(next); }}>Next</Button>
            </nav>
          )}
        </>
      )}

      <Alert tone="neutral" className="mt-8">
        Decisions cannot be edited or deleted, by anyone. That is deliberate: the history is what
        makes a badge auditable.
      </Alert>
    </Page>
  );
}
