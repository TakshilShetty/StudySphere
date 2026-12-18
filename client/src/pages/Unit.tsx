import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Upload, ShieldCheck, Inbox } from 'lucide-react';
import { api } from '@/lib/api';
import type { Category, Material, Pagination, Subject } from '@/lib/types';
import { Page, PageHeader, Badge, Skeleton, EmptyState, ButtonLink, Button, Select } from '@/components/ui';
import { MaterialCard, MaterialCardSkeleton } from '@/components/MaterialCard';
import { ErrorState } from '@/pages/Status';
import { cn, pluralize } from '@/lib/utils';

interface UnitResponse {
  subject: Subject;
  unit: { id: string; number: number; name: string; titleVerified: boolean; materialCount: number; verifiedCount: number };
  categories: (Category & { count: number; verifiedCount: number })[];
}

/**
 * Unit page.
 *
 * All four categories are always shown, including the ones with zero items, so
 * a student can see at a glance what is missing rather than wondering whether a
 * category exists (brief §8).
 */
export function UnitPage() {
  const { subjectId, unitId } = useParams();
  const [params, setParams] = useSearchParams();
  const category = params.get('category') || '';
  const [verifiedOnly, setVerifiedOnly] = useState(params.get('verifiedOnly') === 'true');
  const [sort, setSort] = useState(params.get('sort') || 'relevance');

  const header = useQuery({
    queryKey: ['unit', subjectId, unitId],
    queryFn: () => api.get<UnitResponse>(`/academics/subjects/${subjectId}/units/${unitId}`),
    enabled: !!subjectId && !!unitId,
  });

  const list = useQuery({
    queryKey: ['materials', subjectId, unitId, category, verifiedOnly, sort],
    queryFn: () => api.get<{ materials: Material[]; pagination: Pagination }>(
      `/materials?subjectId=${subjectId}&unitId=${unitId}${category ? `&category=${category}` : ''}${verifiedOnly ? '&verifiedOnly=true' : ''}&sort=${sort}`
    ),
    enabled: !!subjectId && !!unitId,
  });

  function chooseCategory(value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set('category', value); else next.delete('category');
    setParams(next, { replace: true });
  }

  if (header.error) return <Page><ErrorState error={header.error} onRetry={header.refetch} context="That unit" /></Page>;

  if (header.isPending) {
    return (
      <Page>
        <Skeleton className="mb-2 h-8 w-64" />
        <Skeleton className="mb-6 h-4 w-48" />
        <div className="mb-6 grid gap-px rounded-lg border-1.5 border-line-strong shadow-card bg-line sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="bg-surface p-4"><Skeleton className="h-10 w-full" /></div>)}
        </div>
      </Page>
    );
  }

  const { subject, unit, categories } = header.data;
  const activeCategory = categories.find((c) => c.value === category);

  return (
    <Page>
      <PageHeader
        breadcrumb={
          <nav className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted" aria-label="Breadcrumb">
            <Link to="/dashboard" className="hover:text-ink">Study Materials</Link>
            <ChevronRight className="h-3 w-3" aria-hidden="true" />
            <Link to={`/subjects/${subject.id}`} className="truncate hover:text-ink">{subject.name}</Link>
            <ChevronRight className="h-3 w-3" aria-hidden="true" />
            <span>Unit {unit.number}</span>
          </nav>
        }
        title={`Unit ${unit.number}${unit.name && unit.name !== `Unit ${unit.number}` ? ` — ${unit.name}` : ''}`}
        description={
          unit.materialCount === 0
            ? 'No study materials available yet.'
            : `${pluralize(unit.materialCount, 'material')}${unit.verifiedCount ? ` · ${unit.verifiedCount} senior verified` : ''}`
        }
        action={
          <ButtonLink to={`/upload?subjectId=${subject.id}&unitId=${unit.id}${category ? `&category=${category}` : ''}`} size="sm">
            <Upload className="h-4 w-4" aria-hidden="true" />
            Upload here
          </ButtonLink>
        }
      />

      {/* ── All four categories, zeros included ── */}
      <div className="stagger mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {categories.map((entry) => {
          const active = category === entry.value;
          return (
            <button
              key={entry.value}
              type="button"
              onClick={() => chooseCategory(active ? '' : entry.value)}
              aria-pressed={active}
              className={cn(
                'lift flex flex-col items-start gap-1.5 rounded-xl border p-4 text-left',
                active
                  ? 'border-accent bg-accent-soft ring-1 ring-accent/30'
                  : 'border-line bg-surface hover:border-accent'
              )}
            >
              <span className={cn('text-xs font-medium', active ? 'text-accent' : 'text-ink-muted')}>{entry.label}</span>
              <span className="flex items-baseline gap-2">
                <span className={cn('text-2xl font-semibold tabular-nums tracking-tight',
                  entry.count === 0 ? 'text-ink-faint' : active ? 'text-accent' : 'text-ink')}>
                  {entry.count}
                </span>
                {entry.verifiedCount > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-2xs font-medium text-verified">
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    {entry.verifiedCount}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        {activeCategory && (
          <Badge tone="accent">
            Showing {activeCategory.label}
            <button type="button" onClick={() => chooseCategory('')} className="ml-1 underline" aria-label="Clear category filter">clear</button>
          </Badge>
        )}
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-ink-muted">
          <input
            type="checkbox"
            checked={verifiedOnly}
            onChange={(e) => setVerifiedOnly(e.target.checked)}
            className="h-4 w-4 rounded border-line-strong text-accent"
          />
          Senior verified only
        </label>
        <div className="ml-auto">
          <label htmlFor="unit-sort" className="sr-only">Sort materials</label>
          <Select id="unit-sort" value={sort} onChange={(e) => setSort(e.target.value)} className="h-9 w-auto text-sm">
            <option value="relevance">Most trusted</option>
            <option value="newest">Newest</option>
            <option value="rating">Highest rated</option>
            <option value="downloads">Most downloaded</option>
          </Select>
        </div>
      </div>

      {list.error && <ErrorState error={list.error} onRetry={list.refetch} />}

      {list.isPending && (
        <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <MaterialCardSkeleton key={i} />)}</div>
      )}

      {list.data && list.data.materials.length === 0 && (
        <EmptyState
          icon={<Inbox className="h-8 w-8" />}
          title={
            verifiedOnly ? 'Nothing verified here yet'
              : activeCategory ? `No ${activeCategory.label.toLowerCase()} for this unit yet`
              : 'No study materials available yet.'
          }
          description={
            verifiedOnly
              ? 'There may be material awaiting review. Clear the filter to see it.'
              : 'Be the first to add something. Uploads go to a Senior Verifier before they carry a badge.'
          }
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <ButtonLink to={`/upload?subjectId=${subject.id}&unitId=${unit.id}${category ? `&category=${category}` : ''}`}>
                <Upload className="h-4 w-4" aria-hidden="true" />
                Upload to this unit
              </ButtonLink>
              {verifiedOnly && <Button variant="secondary" onClick={() => setVerifiedOnly(false)}>Show everything</Button>}
            </div>
          }
        />
      )}

      {list.data && list.data.materials.length > 0 && (
        <div className="stagger space-y-2">
          {list.data.materials.map((material) => <MaterialCard key={material.id} material={material} />)}
        </div>
      )}
    </Page>
  );
}
