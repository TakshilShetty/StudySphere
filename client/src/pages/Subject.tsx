import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ShieldCheck, Upload, ChevronRight, Info, FlaskConical } from 'lucide-react';
import { api } from '@/lib/api';
import type { Subject } from '@/lib/types';
import { Page, PageHeader, Badge, Skeleton, EmptyState, ButtonLink, Alert, SectionHeading } from '@/components/ui';
import { ErrorState } from '@/pages/Status';
import { cn, pluralize, yearLabel } from '@/lib/utils';

/**
 * Subject page: the list of units.
 *
 * Every unit from the syllabus appears whether or not it holds material, and an
 * empty one links to upload rather than being hidden (brief §7).
 */
export function SubjectPage() {
  const { subjectId } = useParams();
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['subject', subjectId],
    queryFn: () => api.get<{ subject: Subject }>(`/academics/subjects/${subjectId}`),
    enabled: !!subjectId,
  });

  if (error) return <Page><ErrorState error={error} onRetry={refetch} context="That subject" /></Page>;

  if (isPending) {
    return (
      <Page>
        <Skeleton className="mb-2 h-8 w-80" />
        <Skeleton className="mb-8 h-4 w-56" />
        <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}</div>
      </Page>
    );
  }

  const subject = data.subject;
  const units = subject.units || [];

  return (
    <Page>
      <PageHeader
        breadcrumb={
          <nav className="flex items-center gap-1.5 text-xs text-ink-muted" aria-label="Breadcrumb">
            <Link to="/dashboard" className="hover:text-ink">Study Materials</Link>
            <ChevronRight className="h-3 w-3" aria-hidden="true" />
            <span className="truncate">{subject.groupName}</span>
          </nav>
        }
        title={subject.name}
        description={[
          subject.code,
          yearLabel(subject.yearOfStudy),
          subject.semester ? `Semester ${subject.semester}` : null,
          subject.credits ? `${subject.credits} credits` : null,
        ].filter(Boolean).join(' · ')}
        action={
          units.length > 0 && (
            <ButtonLink to={`/upload?subjectId=${subject.id}`} size="sm">
              <Upload className="h-4 w-4" aria-hidden="true" />
              Upload to this subject
            </ButtonLink>
          )
        }
      />

      {/* Summary line, exactly as the brief describes it. */}
      <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border-1.5 border-line-strong shadow-card bg-surface px-4 py-3 text-sm">
        <span className="font-medium text-ink">{units.length ? pluralize(units.length, 'unit') : 'Laboratory course'}</span>
        <span className="text-ink-muted">{pluralize(subject.materialCount, 'material')}</span>
        {subject.verifiedCount > 0 && (
          <span className="inline-flex items-center gap-1.5 font-medium text-verified">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            {subject.verifiedCount} senior verified
          </span>
        )}
        {!subject.syllabusVerified && (
          <Badge tone="warn" className="ml-auto">Catalogue not confirmed against an official syllabus</Badge>
        )}
      </div>

      {subject.note && <Alert tone="neutral" className="mb-6">{subject.note}</Alert>}

      {units.length === 0 ? (
        <EmptyState
          icon={<FlaskConical className="h-8 w-8" />}
          title="This is a laboratory or activity course"
          description="The syllabus defines no unit structure for it, so there are no unit pages. Material for courses like this belongs with the subject that covers the theory."
          action={<ButtonLink to="/dashboard" variant="secondary">Back to my subjects</ButtonLink>}
        />
      ) : (
        <>
          <SectionHeading title="Units" description="Open a unit to see its notes, short notes, previous year questions and solved questions." />
          <ol className="stagger space-y-2">
            {units.map((unit) => (
              <li key={unit.id}>
                <Link
                  to={`/subjects/${subject.id}/units/${unit.id}`}
                  className={cn(
                    'lift group flex items-center gap-4 rounded-xl border bg-surface px-4 py-4 hover:border-accent',
                    unit.materialCount ? 'border-line' : 'border-dashed border-line-strong'
                  )}
                >
                  <span className={cn(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-sm font-semibold transition-colors',
                    unit.verifiedCount ? 'bg-verified-soft text-verified'
                      : unit.materialCount ? 'bg-accent-soft text-accent'
                      : 'bg-surface-sunken text-ink-faint'
                  )}>
                    {unit.number}
                  </span>

                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink group-hover:text-accent">
                      <span className="truncate">Unit {unit.number}{unit.name && unit.name !== `Unit ${unit.number}` ? ` — ${unit.name}` : ''}</span>
                      {!unit.titleVerified && (
                        <span className="inline-flex items-center gap-1 text-2xs font-normal text-ink-faint" title="The unit title has not been confirmed against the official syllabus">
                          <Info className="h-3 w-3" aria-hidden="true" />
                          title unconfirmed
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {unit.materialCount === 0
                        ? 'No study materials available yet.'
                        : <>
                            {pluralize(unit.materialCount, 'material')}
                            {unit.verifiedCount > 0 && <span className="text-verified"> · {unit.verifiedCount} senior verified</span>}
                          </>}
                    </p>
                  </div>

                  <ChevronRight className="h-4 w-4 shrink-0 text-ink-faint group-hover:text-accent" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ol>
        </>
      )}

      {subject.sourceUrl && (
        <p className="mt-6 text-xs text-ink-faint">
          Catalogue source: {subject.source}
          {' · '}
          <a href={subject.sourceUrl} target="_blank" rel="noreferrer noopener" className="underline hover:text-ink-muted">view source</a>
        </p>
      )}
    </Page>
  );
}
