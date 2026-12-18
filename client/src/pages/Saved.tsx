import { useQuery } from '@tanstack/react-query';
import { Bookmark } from 'lucide-react';
import { api } from '@/lib/api';
import type { Material, Pagination } from '@/lib/types';
import { Page, PageHeader, EmptyState, ButtonLink } from '@/components/ui';
import { MaterialCard, MaterialCardSkeleton } from '@/components/MaterialCard';
import { ErrorState } from '@/pages/Status';

/** Saved materials. A material removed later simply drops out of this list. */
export function SavedPage() {
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['bookmarks'],
    queryFn: () => api.get<{ materials: Material[]; pagination: Pagination }>('/bookmarks'),
  });

  if (error) return <Page><ErrorState error={error} onRetry={refetch} context="Your saved materials" /></Page>;

  return (
    <Page>
      <PageHeader title="Saved materials" description="Everything you have saved for later." />

      {isPending && <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <MaterialCardSkeleton key={i} />)}</div>}

      {data && data.materials.length === 0 && (
        <EmptyState
          icon={<Bookmark className="h-8 w-8" />}
          title="Nothing saved yet"
          description="Use the Save button on a material to keep it here."
          action={<ButtonLink to="/dashboard" variant="secondary">Browse your subjects</ButtonLink>}
        />
      )}

      {data && data.materials.length > 0 && (
        <div className="space-y-2">
          {data.materials.map((material) => <MaterialCard key={material.id} material={material} />)}
        </div>
      )}
    </Page>
  );
}
