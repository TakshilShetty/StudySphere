import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { EyeOff, Eye, Trash2, ShieldAlert } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import type { Material, Pagination } from '@/lib/types';
import { Page, PageHeader, Button, Alert, Badge, Skeleton, EmptyState, StatusChip } from '@/components/ui';
import { ErrorState } from '@/pages/Status';
import { formatRelative } from '@/lib/utils';

/**
 * Content moderation, kept separate from verification.
 *
 * Hiding something is a moderation action and does not touch its verification
 * status; a verified material that is hidden simply stops being listed.
 */
export function AdminModerationPage() {
  const queryClient = useQueryClient();
  const [view, setView] = useState<'reported' | 'all'>('reported');
  const [message, setMessage] = useState<{ tone: 'accent' | 'danger'; text: string } | null>(null);

  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['admin-moderation', view],
    queryFn: () => api.get<{ materials: Material[]; pagination: Pagination }>(
      view === 'reported' ? '/materials?sort=newest&limit=50' : '/materials?sort=newest&limit=50'
    ),
  });

  const moderate = useMutation({
    mutationFn: ({ id, status, note }: { id: string; status: string; note?: string }) =>
      api.patch(`/admin/materials/${id}/moderation`, { status, note }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-moderation'] });
      void queryClient.invalidateQueries({ queryKey: ['materials'] });
      setMessage({ tone: 'accent', text: 'Moderation updated.' });
    },
    onError: (err) => setMessage({ tone: 'danger', text: err instanceof ApiError ? err.message : 'Could not update that material.' }),
  });

  if (error) return <Page><ErrorState error={error} onRetry={refetch} /></Page>;

  const materials = data?.materials || [];
  const reported = materials.filter((m) => (m.reportCount || 0) > 0 || m.moderationStatus === 'hidden');
  const shown = view === 'reported' ? reported : materials;

  return (
    <Page>
      <PageHeader title="Content moderation" description="Hide or remove material. This is separate from senior verification." />

      {message && <Alert tone={message.tone} className="mb-4">{message.text}</Alert>}

      <Alert tone="neutral" className="mb-6">
        Moderation and verification are independent. Hiding a verified material removes it from
        listings but keeps its badge and review history intact; it reappears unchanged if you list it again.
      </Alert>

      <div className="mb-5 flex gap-2" role="tablist" aria-label="Moderation view">
        <Button
          size="sm"
          role="tab"
          aria-selected={view === 'reported'}
          variant={view === 'reported' ? 'primary' : 'secondary'}
          onClick={() => setView('reported')}
        >
          Reported or hidden
          <Badge tone={view === 'reported' ? 'neutral' : 'neutral'}>{reported.length}</Badge>
        </Button>
        <Button
          size="sm"
          role="tab"
          aria-selected={view === 'all'}
          variant={view === 'all' ? 'primary' : 'secondary'}
          onClick={() => setView('all')}
        >
          Recent uploads
          <Badge tone="neutral">{materials.length}</Badge>
        </Button>
      </div>

      {isPending && <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20 w-full" />)}</div>}

      {!isPending && shown.length === 0 && (
        <EmptyState
          icon={<ShieldAlert className="h-8 w-8" />}
          title={view === 'reported' ? 'Nothing reported or hidden' : 'No recent uploads'}
          description={view === 'reported' ? 'Material auto-hidden by reports would appear here.' : undefined}
        />
      )}

      {shown.length > 0 && (
        <ul className="overflow-hidden rounded-lg border-1.5 border-line-strong shadow-card">
          {shown.map((material, index) => (
            <li key={material.id} className={index > 0 ? 'border-t border-line' : undefined}>
              <div className="flex flex-wrap items-start gap-3 bg-surface px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <Link to={`/materials/${material.id}`} className="min-w-0 break-words text-sm font-medium text-ink hover:text-accent">
                      {material.title}
                    </Link>
                    <StatusChip status={material.verificationStatus} />
                    {material.moderationStatus === 'hidden' && <Badge tone="warn">Hidden</Badge>}
                    {!!material.reportCount && <Badge tone="danger">{material.reportCount} report(s)</Badge>}
                  </p>
                  <p className="mt-1 text-xs text-ink-muted">
                    {material.academic.subjectName} · Unit {material.academic.unitNumber} · {material.categoryLabel}
                  </p>
                  <p className="text-2xs text-ink-faint">by {material.uploader.name} · {formatRelative(material.createdAt)}</p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {material.moderationStatus === 'listed' ? (
                    <Button size="sm" variant="secondary" loading={moderate.isPending}
                      onClick={() => { const note = window.prompt('Why is this being hidden? (shown to the uploader)') || ''; if (note !== null) moderate.mutate({ id: material.id, status: 'hidden', note }); }}>
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      Hide
                    </Button>
                  ) : (
                    <Button size="sm" variant="secondary" loading={moderate.isPending}
                      onClick={() => moderate.mutate({ id: material.id, status: 'listed' })}>
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      List again
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" className="text-danger hover:bg-danger-soft" loading={moderate.isPending}
                    onClick={() => { if (window.confirm('Remove this material from the platform? Its review history is kept.')) moderate.mutate({ id: material.id, status: 'removed', note: 'Removed by an administrator' }); }}>
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Remove
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
