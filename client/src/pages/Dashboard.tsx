import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Compass, Settings2, BookOpen, Clock, Bookmark, FileUp, Upload } from 'lucide-react';
import { api } from '@/lib/api';
import type { Material, Subject, AcademicGroup } from '@/lib/types';
import { Page, PageHeader, SectionHeading, ButtonLink, EmptyState, Alert, Badge, StatusChip } from '@/components/ui';
import { cn } from '@/lib/utils';
import { SubjectCard, SubjectCardSkeleton } from '@/components/SubjectCard';
import { MaterialCard } from '@/components/MaterialCard';
import { ErrorState } from '@/pages/Status';
import { useSession } from '@/lib/store';
import { yearLabel } from '@/lib/utils';

interface DashboardData {
  needsSetup: boolean;
  group: AcademicGroup | null;
  yearOfStudy: number | null;
  semester: number | null;
  subjects: Subject[];
  continueReading: Material[];
  savedCount: number;
  myUploadCounts: Record<string, number>;
  unreadNotifications: number;
}

/**
 * The student dashboard.
 *
 * Subjects come first (brief §5). Unrelated analytics are kept off this screen
 * deliberately: there are no charts, no fabricated totals, just the subjects
 * for the saved year and semester, what the student was last reading, and the
 * state of their own uploads.
 */
export function DashboardPage() {
  const user = useSession((s) => s.user);
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.get<DashboardData>('/dashboard'),
  });

  if (error) {
    return <Page><ErrorState error={error} onRetry={refetch} context="Your dashboard" /></Page>;
  }

  if (isPending) {
    return (
      <Page>
        <PageHeader title="Study Materials" description="Loading your subjects…" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => <SubjectCardSkeleton key={i} />)}
        </div>
      </Page>
    );
  }

  if (data.needsSetup) {
    return (
      <Page>
        <PageHeader
          title={`Welcome, ${user?.name?.split(' ')[0] || 'there'}`}
          description="Tell StudySphere which year and branch you are in, and your subjects will be here every time you return."
        />
        <EmptyState
          icon={<Compass className="h-10 w-10" />}
          title="Set up your academic details"
          description="It takes about twenty seconds. You can change it later, and you can still browse any other branch without losing your default."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <ButtonLink to="/setup">Set up my subjects</ButtonLink>
              <ButtonLink to="/browse" variant="secondary">Browse without setting up</ButtonLink>
            </div>
          }
        />
      </Page>
    );
  }

  const pending = data.myUploadCounts.pending || 0;
  const changesRequested = data.myUploadCounts.changes_requested || 0;

  const allUnits = data.subjects.flatMap((s) => s.units || []);
  const unitsTotal = allUnits.length;
  const unitsCovered = allUnits.filter((u) => u.materialCount > 0).length;
  const materialsTotal = data.subjects.reduce((n, s) => n + s.materialCount, 0);
  const verifiedTotal = data.subjects.reduce((n, s) => n + s.verifiedCount, 0);

  return (
    <Page>
      {/* ── Context band ──────────────────────────────────────────────────
          Where you are, and how much of the semester actually has material.
          The totals are derived, so they move as people upload and verify.
          ──────────────────────────────────────────────────────────────── */}
      <section className="mb-8 overflow-hidden rounded-xl border-1.5 border-line-strong shadow-card bg-surface">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line bg-gradient-to-br from-accent-soft/70 via-surface to-surface px-5 py-5 sm:px-6">
          <div className="min-w-0">
            <p className="text-2xs font-medium uppercase tracking-widest text-accent">
              {data.group ? data.group.label : 'Study Materials'}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
              {yearLabel(data.yearOfStudy)}
              {data.semester ? <span className="text-ink-muted"> · Semester {data.semester}</span> : null}
            </h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <ButtonLink to="/upload" size="sm">
              <Upload className="h-4 w-4" aria-hidden="true" />
              Upload
            </ButtonLink>
            <ButtonLink to="/browse" variant="secondary" size="sm">
              <Compass className="h-4 w-4" aria-hidden="true" />
              Browse
            </ButtonLink>
            <ButtonLink to="/setup" variant="ghost" size="sm" aria-label="Change your academic details">
              <Settings2 className="h-4 w-4" aria-hidden="true" />
            </ButtonLink>
          </div>
        </div>

        <dl className="grid grid-cols-2 divide-x divide-line sm:grid-cols-4">
          <Stat label="Subjects" value={data.subjects.length} />
          <Stat label="Units covered" value={`${unitsCovered} / ${unitsTotal}`} />
          <Stat label="Materials" value={materialsTotal} />
          <Stat label="Senior verified" value={verifiedTotal} tone="verified" />
        </dl>
      </section>

      {changesRequested > 0 && (
        <Alert
          tone="warn"
          title={changesRequested === 1 ? 'One upload needs your attention' : `${changesRequested} uploads need your attention`}
          className="mb-6"
          action={<ButtonLink to="/my-uploads?status=changes_requested" size="sm" variant="secondary">Review feedback</ButtonLink>}
        >
          A Senior Verifier has asked for changes before these can be verified.
        </Alert>
      )}

      {/* ── Subjects: the primary content of this page ── */}
      <section className="mb-10">
        <SectionHeading
          title="Your subjects"
          description={data.subjects.length ? 'Open a subject to see its units.' : undefined}
        />
        {data.subjects.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-8 w-8" />}
            title="No subjects for this selection yet"
            description="A verified subject list has not been added for this branch and semester. You can browse another selection in the meantime."
            action={<ButtonLink to="/browse" variant="secondary">Browse the catalogue</ButtonLink>}
          />
        ) : (
          <div className="stagger grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.subjects.map((subject) => <SubjectCard key={subject.id} subject={subject} />)}
          </div>
        )}
      </section>

      {/* ── Continue where you left off ── */}
      {data.continueReading.length > 0 && (
        <section className="mb-10">
          <SectionHeading title="Continue reading" description="The last few materials you opened." />
          <div className="stagger grid gap-2 sm:grid-cols-2">
            {data.continueReading.map((material) => <MaterialCard key={material.id} material={material} />)}
          </div>
        </section>
      )}

      {/* ── Compact status strip, not a dashboard of charts ── */}
      <section>
        <div className="stagger grid gap-3 sm:grid-cols-3">
          <StatusTile to="/saved" Icon={Bookmark} label="Saved materials" value={data.savedCount} />
          <StatusTile
            to="/my-uploads"
            Icon={FileUp}
            label="My uploads"
            value={Object.values(data.myUploadCounts).reduce((a, b) => a + b, 0)}
            note={pending ? `${pending} awaiting review` : undefined}
          />
          <StatusTile to="/notifications" Icon={Clock} label="Unread notifications" value={data.unreadNotifications} />
        </div>
      </section>
    </Page>
  );
}

function Stat({ label, value, tone }: { label: string; value: string | number; tone?: 'verified' }) {
  return (
    <div className="px-5 py-3.5 sm:px-6">
      <dt className="text-2xs uppercase tracking-wide text-ink-faint">{label}</dt>
      <dd className={cn('mt-0.5 text-xl font-semibold tabular-nums tracking-tight',
        tone === 'verified' ? 'text-verified' : 'text-ink')}>
        {value}
      </dd>
    </div>
  );
}

function StatusTile({ to, Icon, label, value, note }: { to: string; Icon: typeof Bookmark; label: string; value: number; note?: string }) {
  return (
    <Link
      to={to}
      className="lift group flex items-center gap-3 rounded-xl border-1.5 border-line-strong shadow-card bg-surface px-4 py-4 hover:border-accent"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-sunken text-ink-faint transition-colors group-hover:bg-accent-soft group-hover:text-accent">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-xs text-ink-muted">{label}</p>
        <p className="text-lg font-semibold leading-tight text-ink">{value}</p>
        {note && <p className="text-2xs text-ink-faint">{note}</p>}
      </div>
    </Link>
  );
}

/** Re-exported so My Uploads can show the same chips. */
export { StatusChip, Badge };
