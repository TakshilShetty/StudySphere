import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FileUp, Upload } from 'lucide-react';
import { api } from '@/lib/api';
import type { Material, Pagination } from '@/lib/types';
import { Page, PageHeader, EmptyState, ButtonLink, TabBar, Alert, Skeleton } from '@/components/ui';
import { MaterialCard, MaterialCardSkeleton } from '@/components/MaterialCard';
import { ErrorState } from '@/pages/Status';

const TABS = [
  { key: '', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'changes_requested', label: 'Changes requested' },
  { key: 'verified', label: 'Verified' },
  { key: 'rejected', label: 'Rejected' },
];

/** The uploader's own submissions, with reviewer feedback where it exists. */
export function MyUploadsPage() {
  const [params] = useSearchParams();
  const status = params.get('status') || '';

  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['my-uploads', status],
    queryFn: () => api.get<{ materials: Material[]; counts: Record<string, number>; pagination: Pagination }>(
      `/materials/mine${status ? `?status=${status}` : ''}`
    ),
  });

  if (error) return <Page><ErrorState error={error} onRetry={refetch} context="Your uploads" /></Page>;

  const counts = data?.counts || {};
  const needsAttention = counts.changes_requested || 0;

  return (
    <Page>
      <PageHeader
        title="My Uploads"
        description="Everything you have submitted, and where it stands."
        action={<ButtonLink to="/upload" size="sm"><Upload className="h-4 w-4" aria-hidden="true" />Upload</ButtonLink>}
      />

      {needsAttention > 0 && status !== 'changes_requested' && (
        <Alert tone="warn" title={needsAttention === 1 ? 'One upload needs changes' : `${needsAttention} uploads need changes`} className="mb-5">
          A Senior Verifier has asked for changes. Open each one to read the feedback.
        </Alert>
      )}

      <TabBar
        className="mb-5"
        tabs={TABS.map((tab) => ({
          to: tab.key ? `/my-uploads?status=${tab.key}` : '/my-uploads',
          label: tab.label,
          count: tab.key ? counts[tab.key] : Object.values(counts).reduce((a, b) => a + b, 0),
          active: status === tab.key,
        }))}
      />

      {isPending && <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <MaterialCardSkeleton key={i} />)}</div>}

      {data && data.materials.length === 0 && (
        <EmptyState
          icon={<FileUp className="h-8 w-8" />}
          title={status ? 'Nothing in this state' : 'You have not uploaded anything yet'}
          description={status ? 'Try another tab.' : 'Share your notes with the people in your semester. Every submission goes to a Senior Verifier first.'}
          action={!status && <ButtonLink to="/upload"><Upload className="h-4 w-4" aria-hidden="true" />Upload your first material</ButtonLink>}
        />
      )}

      {data && data.materials.length > 0 && (
        <div className="space-y-2">
          {data.materials.map((material) => <MaterialCard key={material.id} material={material} showStatus />)}
        </div>
      )}

      {!data && !isPending && <Skeleton className="h-20 w-full" />}
    </Page>
  );
}
