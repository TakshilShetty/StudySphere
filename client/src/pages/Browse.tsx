import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Compass, ChevronRight, BookOpen } from 'lucide-react';
import { api } from '@/lib/api';
import type { AcademicGroup, Scheme, Subject } from '@/lib/types';
import { Page, PageHeader, Alert, Badge, EmptyState, ButtonLink, Select, Field } from '@/components/ui';
import { SubjectCard, SubjectCardSkeleton } from '@/components/SubjectCard';
import { ErrorState } from '@/pages/Status';
import { useBrowse } from '@/lib/store';
import { cn } from '@/lib/utils';

interface Bootstrap {
  schemes: Scheme[];
  years: { value: number; label: string; semesters: number[] }[];
}

interface SubjectsResponse {
  group: AcademicGroup;
  catalogueAvailable: boolean;
  catalogueNote: string;
  subjects: Subject[];
  electives: { value: string; label: string; options: Subject[] }[];
}

/**
 * Browse any branch without touching the saved default (brief §5).
 *
 * The selection lives in its own store, so leaving this page and returning to
 * the dashboard still shows the student's own subjects.
 */
export function BrowsePage() {
  const { schemeId, yearOfStudy, groupId, semester, set, resetBelow } = useBrowse();
  const [touched, setTouched] = useState(false);

  const { data: bootstrap } = useQuery({ queryKey: ['bootstrap'], queryFn: () => api.get<Bootstrap>('/academics/bootstrap'), staleTime: 300_000 });

  useEffect(() => {
    if (!schemeId && bootstrap?.schemes.length) {
      set({ schemeId: (bootstrap.schemes.find((s) => s.isCurrent) || bootstrap.schemes[0]).id });
    }
  }, [bootstrap, schemeId, set]);

  const { data: groups } = useQuery({
    queryKey: ['groups', schemeId, yearOfStudy],
    queryFn: () => api.get<{ groups: AcademicGroup[] }>(`/academics/groups?schemeId=${schemeId}&yearOfStudy=${yearOfStudy}`),
    enabled: !!schemeId && !!yearOfStudy,
  });

  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['browse-subjects', groupId, yearOfStudy, semester],
    queryFn: () => api.get<SubjectsResponse>(
      `/academics/subjects?groupId=${groupId}&yearOfStudy=${yearOfStudy}${semester ? `&semester=${semester}` : ''}`
    ),
    enabled: !!groupId && !!yearOfStudy,
  });

  const selectedYear = bootstrap?.years.find((y) => y.value === yearOfStudy);

  return (
    <Page>
      <PageHeader
        title="Browse the catalogue"
        description="Look at any year, branch or cycle. This does not change the subjects on your dashboard."
        action={<ButtonLink to="/dashboard" variant="ghost" size="sm">Back to my subjects</ButtonLink>}
      />

      <div className={cn('mb-6 grid gap-3 rounded-lg border-1.5 border-line-strong shadow-card bg-surface p-4 sm:grid-cols-2',
        (bootstrap?.schemes.length || 0) > 1 ? 'lg:grid-cols-4' : 'lg:grid-cols-3')}>
        {/* The scheme control appears only when there is more than one scheme. */}
        {(bootstrap?.schemes.length || 0) > 1 && (
          <Field label="Scheme" htmlFor="browse-scheme">
            <Select
              id="browse-scheme"
              value={schemeId || ''}
              onChange={(e) => { set({ schemeId: e.target.value }); resetBelow('scheme'); setTouched(true); }}
            >
              {bootstrap?.schemes.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
        )}

        <Field label="Year of study" htmlFor="browse-year">
          <Select
            id="browse-year"
            value={yearOfStudy ?? ''}
            onChange={(e) => { set({ yearOfStudy: Number(e.target.value) || null }); resetBelow('year'); setTouched(true); }}
          >
            <option value="">Choose a year</option>
            {bootstrap?.years.map((y) => <option key={y.value} value={y.value}>{y.label}</option>)}
          </Select>
        </Field>

        <Field label={yearOfStudy === 1 ? 'Cycle' : 'Branch or cluster'} htmlFor="browse-group">
          <Select
            id="browse-group"
            value={groupId || ''}
            disabled={!yearOfStudy}
            onChange={(e) => { set({ groupId: e.target.value }); resetBelow('group'); setTouched(true); }}
          >
            <option value="">{yearOfStudy ? 'Choose one' : 'Pick a year first'}</option>
            {groups?.groups.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
          </Select>
        </Field>

        <Field label="Semester" htmlFor="browse-semester">
          <Select
            id="browse-semester"
            value={semester ?? ''}
            disabled={!groupId || !selectedYear}
            onChange={(e) => { set({ semester: Number(e.target.value) || null }); setTouched(true); }}
          >
            <option value="">All</option>
            {selectedYear?.semesters.map((value) => <option key={value} value={value}>Semester {value}</option>)}
          </Select>
        </Field>
      </div>

      {!groupId && (
        <EmptyState
          icon={<Compass className="h-8 w-8" />}
          title="Choose a year and branch"
          description="Pick a selection above to see its subjects and units."
        />
      )}

      {groupId && error && <ErrorState error={error} onRetry={refetch} context="That selection" />}

      {groupId && isPending && (
        <div className="hairline-grid grid grid-cols-1 overflow-hidden rounded-lg sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => <SubjectCardSkeleton key={i} />)}
        </div>
      )}

      {data && (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold tracking-tight text-ink">{data.group.label}</h2>
            {data.group.isCatalogued
              ? <Badge tone="verified">Catalogued</Badge>
              : <Badge tone="warn">No verified subject list</Badge>}
          </div>

          {data.group.note && <Alert tone="neutral" className="mb-4">{data.group.note}</Alert>}

          {!data.catalogueAvailable ? (
            <EmptyState
              icon={<BookOpen className="h-8 w-8" />}
              title="No verified subject list for this combination yet"
              description={`${data.catalogueNote} Rather than guess at a curriculum, StudySphere leaves this empty until an administrator adds the real syllabus.`}
              action={<ButtonLink to="/dashboard" variant="secondary">Back to my subjects</ButtonLink>}
            />
          ) : (
            <>
              <div className="hairline-grid grid grid-cols-1 overflow-hidden rounded-lg sm:grid-cols-2 lg:grid-cols-3">
                {data.subjects.filter((s) => s.electiveGroup === 'core').map((subject) => (
                  <SubjectCard key={subject.id} subject={subject} />
                ))}
              </div>

              {data.electives.map((family) => (
                <section key={family.value} className="mt-8">
                  <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-faint">{family.label}</h3>
                  <div className="hairline-grid grid grid-cols-1 overflow-hidden rounded-lg sm:grid-cols-2 lg:grid-cols-3">
                    {family.options.map((subject) => <SubjectCard key={subject.id} subject={subject} />)}
                  </div>
                </section>
              ))}
            </>
          )}
        </>
      )}

      {touched && (
        <p className="mt-8 flex items-center gap-1.5 text-xs text-ink-faint">
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          Browsing here does not change your saved dashboard. <Link to="/setup" className="font-medium text-accent underline">Change your default</Link> if you have switched branch.
        </p>
      )}
    </Page>
  );
}
