import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { SearchX, Lightbulb } from 'lucide-react';
import { api } from '@/lib/api';
import type { Category, Material, Pagination } from '@/lib/types';
import { Page, PageHeader, Badge, EmptyState, Button, Select, Alert } from '@/components/ui';
import { MaterialCard, MaterialCardSkeleton } from '@/components/MaterialCard';
import { SearchBox } from '@/components/SearchBox';
import { ErrorState } from '@/pages/Status';
import { cn, pluralize } from '@/lib/utils';

interface SearchResponse {
  query: string;
  interpreted: { unitNumber: number | null; category: string | null; semester: number | null; expandedTerms: string[] };
  didYouMean: string | null;
  materials: Material[];
  categoryCounts: (Category & { count: number })[];
  pagination: Pagination;
}

/** Search results, showing how the query was interpreted so it is never a black box. */
export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const query = params.get('q') || '';
  const category = params.get('category') || '';
  const verifiedOnly = params.get('verifiedOnly') === 'true';
  const sort = params.get('sort') || 'relevance';
  const page = Number(params.get('page')) || 1;

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === '') next.delete(key); else next.set(key, value);
    }
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };

  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['search', query, category, verifiedOnly, sort, page],
    queryFn: () => api.get<SearchResponse>(
      `/search?q=${encodeURIComponent(query)}${category ? `&category=${category}` : ''}${verifiedOnly ? '&verifiedOnly=true' : ''}&sort=${sort}&page=${page}`
    ),
    enabled: query.length > 0,
  });

  return (
    <Page>
      <PageHeader title="Search" description="Abbreviations, unit numbers and category words all work." />

      <div className="mb-6 max-w-xl">
        <SearchBox autoFocus={!query} />
      </div>

      {!query && (
        <EmptyState
          icon={<Lightbulb className="h-8 w-8" />}
          title="Search by subject, unit or category"
          description="For example: “DSA Unit 4”, “OS short notes”, “ADLD solved questions”, “Mathematics PYQ” or “Physics Unit 1”."
        />
      )}

      {query && error && <ErrorState error={error} onRetry={refetch} />}

      {query && isPending && (
        <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <MaterialCardSkeleton key={i} />)}</div>
      )}

      {data && (
        <>
          {/* How the query was read. */}
          {(data.interpreted.unitNumber || data.interpreted.category || data.interpreted.semester) && (
            <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <span>Read as:</span>
              {data.interpreted.unitNumber && <Badge tone="accent">Unit {data.interpreted.unitNumber}</Badge>}
              {data.interpreted.category && (
                <Badge tone="accent">{data.categoryCounts.find((c) => c.value === data.interpreted.category)?.label}</Badge>
              )}
              {data.interpreted.semester && <Badge tone="accent">Semester {data.interpreted.semester}</Badge>}
            </div>
          )}

          {data.didYouMean && (
            <Alert tone="neutral" className="mb-4">
              Showing results for <strong className="text-ink">{data.didYouMean}</strong>.
            </Alert>
          )}

          <div className="mb-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => update({ category: null })}
              aria-pressed={!category}
              className={cn(
                'rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors',
                !category ? 'border-accent bg-accent-soft text-accent' : 'border-line-strong bg-surface text-ink-muted hover:text-ink'
              )}
            >
              All ({data.pagination.total})
            </button>
            {data.categoryCounts.map((entry) => (
              <button
                key={entry.value}
                type="button"
                onClick={() => update({ category: category === entry.value ? null : entry.value })}
                aria-pressed={category === entry.value}
                disabled={entry.count === 0 && category !== entry.value}
                className={cn(
                  'rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-40',
                  category === entry.value ? 'border-accent bg-accent-soft text-accent' : 'border-line-strong bg-surface text-ink-muted hover:text-ink'
                )}
              >
                {entry.label} ({entry.count})
              </button>
            ))}

            <label className="ml-2 inline-flex cursor-pointer items-center gap-2 text-sm text-ink-muted">
              <input
                type="checkbox"
                checked={verifiedOnly}
                onChange={(e) => update({ verifiedOnly: e.target.checked ? 'true' : null })}
                className="h-4 w-4 rounded border-line-strong text-accent"
              />
              Verified only
            </label>

            <div className="ml-auto">
              <label htmlFor="search-sort" className="sr-only">Sort results</label>
              <Select id="search-sort" value={sort} onChange={(e) => update({ sort: e.target.value })} className="h-9 w-auto text-sm">
                <option value="relevance">Most trusted</option>
                <option value="newest">Newest</option>
                <option value="rating">Highest rated</option>
                <option value="downloads">Most downloaded</option>
              </Select>
            </div>
          </div>

          {data.materials.length === 0 ? (
            <EmptyState
              icon={<SearchX className="h-8 w-8" />}
              title={`Nothing found for “${data.query}”`}
              description={
                verifiedOnly
                  ? 'There may be unverified material that matches. Try clearing the verified filter.'
                  : 'Try a shorter query, the subject abbreviation, or browse the catalogue by unit instead.'
              }
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  {verifiedOnly && <Button variant="secondary" onClick={() => update({ verifiedOnly: null })}>Include unverified</Button>}
                  {category && <Button variant="secondary" onClick={() => update({ category: null })}>Search all categories</Button>}
                </div>
              }
            />
          ) : (
            <>
              <p className="mb-3 text-sm text-ink-muted">{pluralize(data.pagination.total, 'result')}</p>
              <div className="stagger space-y-2">
                {data.materials.map((material) => <MaterialCard key={material.id} material={material} />)}
              </div>

              {data.pagination.pages > 1 && (
                <nav className="mt-6 flex items-center justify-center gap-2" aria-label="Pagination">
                  <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => update({ page: String(page - 1) })}>Previous</Button>
                  <span className="text-sm text-ink-muted">Page {data.pagination.page} of {data.pagination.pages}</span>
                  <Button variant="secondary" size="sm" disabled={page >= data.pagination.pages} onClick={() => update({ page: String(page + 1) })}>Next</Button>
                </nav>
              )}
            </>
          )}
        </>
      )}
    </Page>
  );
}
