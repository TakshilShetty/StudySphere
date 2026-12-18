import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Inbox, ChevronRight, Clock } from 'lucide-react';
import { api } from '@/lib/api';
import type { Material, Pagination } from '@/lib/types';
import { Page, PageHeader, EmptyState, TabBar, Skeleton, Badge, StatusChip, Button } from '@/components/ui';
import { ErrorState } from '@/pages/Status';
import { formatRelative, pluralize } from '@/lib/utils';

const TABS = [
  { key: 'pending', label: 'Pending' },
  { key: 'resubmitted', label: 'Resubmitted' },
  { key: 'changes_requested', label: 'Changes requested' },
  { key: 'verified', label: 'Verified' },
  { key: 'rejected', label: 'Rejected' },
];

/** The review queue, oldest first for the live tabs. */
export function SeniorQueuePage() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || 'pending';
  const page = Number(params.get('page')) || 1;

  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['senior-queue', status, page],
    queryFn: () => api.get<{ materials: Material[]; counts: Record<string, number>; pagination: Pagination }>(
      `/senior/queue?status=${status}&page=${page}`
    ),
  });

  if (error) return <Page><ErrorState error={error} onRetry={refetch} /></Page>;

  return (
    <Page>
      <PageHeader
        title="Review queue"
        description={status === 'pending' ? 'Oldest submissions first.' : undefined}
      />

      <TabBar
        className="mb-5"
        tabs={TABS.map((tab) => ({
          to: `/senior/queue?status=${tab.key}`,
          label: tab.label,
          count: data?.counts[tab.key],
          active: status === tab.key,
        }))}
      />

      {isPending && <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20 w-full" />)}</div>}

      {data && data.materials.length === 0 && (
        <EmptyState
          icon={<Inbox className="h-8 w-8" />}
          title={status === 'pending' ? 'Nothing waiting for review' : 'Nothing in this state'}
          description={status === 'pending' ? 'New submissions will appear here as students upload them.' : 'Try another tab.'}
        />
      )}

      {data && data.materials.length > 0 && (
        <>
          <p className="mb-3 text-sm text-ink-muted">{pluralize(data.pagination.total, 'submission')}</p>
          <ul className="stagger space-y-2">
            {data.materials.map((material) => (
              <li key={material.id}>
                <Link
                  to={`/senior/materials/${material.id}`}
                  className="lift group flex items-start gap-4 rounded-xl border-1.5 border-line-strong shadow-card bg-surface px-4 py-4 hover:border-verified"
                >
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 break-words text-sm font-medium text-ink group-hover:text-accent">{material.title}</span>
                      <StatusChip status={material.verificationStatus} />
                      {material.revision > 1 && <Badge tone="neutral">Revision {material.revision}</Badge>}
                    </p>
                    <p className="mt-1 text-xs text-ink-muted">
                      {material.academic.subjectName} · Unit {material.academic.unitNumber} · {material.categoryLabel}
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-2xs text-ink-faint">
                      <span>by {material.uploader.name}</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        submitted {formatRelative(material.createdAt)}
                      </span>
                      {material.file && <span>{material.file.kind.toUpperCase()}{material.file.pageCount ? ` · ${material.file.pageCount} pages` : ''}</span>}
                      {material.externalLink && <span>External link</span>}
                    </p>
                  </div>
                  <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-ink-faint group-hover:text-accent" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>

          {data.pagination.pages > 1 && (
            <nav className="mt-6 flex items-center justify-center gap-2" aria-label="Pagination">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => { const next = new URLSearchParams(params); next.set('page', String(page - 1)); setParams(next); }}
              >
                Previous
              </Button>
              <span className="text-sm text-ink-muted">Page {data.pagination.page} of {data.pagination.pages}</span>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= data.pagination.pages}
                onClick={() => { const next = new URLSearchParams(params); next.set('page', String(page + 1)); setParams(next); }}
              >
                Next
              </Button>
            </nav>
          )}
        </>
      )}
    </Page>
  );
}
