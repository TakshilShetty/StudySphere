import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Flag, Check, X } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import type { Pagination } from '@/lib/types';
import { Page, PageHeader, Button, Alert, Badge, Skeleton, EmptyState } from '@/components/ui';
import { ErrorState } from '@/pages/Status';
import { formatRelative, pluralize } from '@/lib/utils';

interface Report {
  id: string;
  reason: string;
  details: string;
  status: string;
  createdAt: string;
  resolutionNote: string;
  material: { id: string; title: string; subjectName: string; unitNumber: number; moderationStatus: string } | null;
  reporter: { name: string; email: string } | null;
}

const REASON_LABELS: Record<string, string> = {
  wrong_content: 'Wrong subject or unit',
  low_quality: 'Poor quality',
  duplicate: 'Duplicate',
  copyright: 'Copyright concern',
  inappropriate: 'Inappropriate',
  spam: 'Spam',
  other: 'Other',
};

export function AdminReportsPage() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState('open');
  const [message, setMessage] = useState<{ tone: 'accent' | 'danger'; text: string } | null>(null);

  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['admin-reports', status],
    queryFn: () => api.get<{ reports: Report[]; pagination: Pagination }>(`/admin/reports?status=${status}`),
  });

  const resolve = useMutation({
    mutationFn: ({ id, action, note }: { id: string; action: string; note: string }) =>
      api.patch(`/admin/reports/${id}`, { action, note }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-reports'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      setMessage({ tone: 'accent', text: 'Report updated and the reporter notified.' });
    },
    onError: (err) => setMessage({ tone: 'danger', text: err instanceof ApiError ? err.message : 'Could not update that report.' }),
  });

  if (error) return <Page><ErrorState error={error} onRetry={refetch} /></Page>;

  return (
    <Page>
      <PageHeader title="Reports" description="What students have flagged." />

      {message && <Alert tone={message.tone} className="mb-4">{message.text}</Alert>}

      <div className="mb-5 flex gap-2">
        {['open', 'resolved', 'dismissed'].map((value) => (
          <Button key={value} size="sm" variant={status === value ? 'primary' : 'secondary'} onClick={() => setStatus(value)} className="capitalize">
            {value}
          </Button>
        ))}
      </div>

      {isPending && <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-24 w-full" />)}</div>}

      {data && data.reports.length === 0 && (
        <EmptyState icon={<Flag className="h-8 w-8" />} title={`No ${status} reports`} description={status === 'open' ? 'Nothing needs your attention.' : undefined} />
      )}

      {data && data.reports.length > 0 && (
        <>
          <p className="mb-3 text-sm text-ink-muted">{pluralize(data.pagination.total, 'report')}</p>
          <ul className="space-y-3">
            {data.reports.map((report) => (
              <li key={report.id} className="rounded-lg border-1.5 border-line-strong shadow-card bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                      <Badge tone="danger">{REASON_LABELS[report.reason] || report.reason}</Badge>
                      {report.material ? (
                        <Link to={`/materials/${report.material.id}`} className="min-w-0 break-words text-sm font-medium text-ink hover:text-accent">
                          {report.material.title}
                        </Link>
                      ) : (
                        <span className="text-sm italic text-ink-muted">The material no longer exists</span>
                      )}
                      {report.material?.moderationStatus === 'hidden' && <Badge tone="warn">Already hidden</Badge>}
                    </p>
                    {report.material && (
                      <p className="mt-1 text-xs text-ink-muted">{report.material.subjectName} · Unit {report.material.unitNumber}</p>
                    )}
                    {report.details && <p className="mt-2 text-sm text-ink-muted">“{report.details}”</p>}
                    <p className="mt-1 text-2xs text-ink-faint">
                      Reported by {report.reporter?.name || 'a deleted account'} · {formatRelative(report.createdAt)}
                    </p>
                    {report.resolutionNote && <p className="mt-1 text-2xs text-ink-faint">Resolution: {report.resolutionNote}</p>}
                  </div>

                  {report.status === 'open' && (
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" loading={resolve.isPending}
                        onClick={() => {
                          const note = window.prompt('What did you do about it? (sent to the reporter)') ?? '';
                          resolve.mutate({ id: report.id, action: 'resolve', note });
                        }}>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Resolve
                      </Button>
                      <Button size="sm" variant="ghost" loading={resolve.isPending}
                        onClick={() => {
                          const note = window.prompt('Why is this being dismissed? (sent to the reporter)') ?? '';
                          resolve.mutate({ id: report.id, action: 'dismiss', note });
                        }}>
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        Dismiss
                      </Button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Page>
  );
}
