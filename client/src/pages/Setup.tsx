import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronRight, Info } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import type { AcademicGroup, Scheme, Subject } from '@/lib/types';
import { Page, PageHeader, Button, Card, CardBody, Alert, Badge, Skeleton } from '@/components/ui';
import { useSession } from '@/lib/store';
import { cn } from '@/lib/utils';

interface Bootstrap {
  schemes: Scheme[];
  years: { value: number; label: string; semesters: number[] }[];
  electiveGroups: { value: string; label: string }[];
}

interface SubjectsResponse {
  group: AcademicGroup;
  catalogueAvailable: boolean;
  catalogueNote: string;
  subjects: Subject[];
  electives: { value: string; label: string; options: Subject[] }[];
}

/**
 * Academic setup (brief §5, §6).
 *
 * Each step resets everything below it, so a stale choice can never survive a
 * change further up. The saved result is the student's default; browsing
 * elsewhere later does not overwrite it.
 */
export function SetupPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, setUser } = useSession();

  const [schemeId, setSchemeId] = useState('');
  const [yearOfStudy, setYearOfStudy] = useState<number | null>(null);
  const [groupId, setGroupId] = useState('');
  const [semester, setSemester] = useState<number | null>(null);
  const [electives, setElectives] = useState<string[]>([]);
  const [message, setMessage] = useState('');

  const { data: bootstrap } = useQuery({ queryKey: ['bootstrap'], queryFn: () => api.get<Bootstrap>('/academics/bootstrap'), staleTime: 300_000 });

  // Preselect the current scheme once it is known.
  useEffect(() => {
    if (!schemeId && bootstrap?.schemes.length) {
      setSchemeId((bootstrap.schemes.find((s) => s.isCurrent) || bootstrap.schemes[0]).id);
    }
  }, [bootstrap, schemeId]);

  const { data: groups } = useQuery({
    queryKey: ['groups', schemeId, yearOfStudy],
    queryFn: () => api.get<{ groups: AcademicGroup[] }>(`/academics/groups?schemeId=${schemeId}&yearOfStudy=${yearOfStudy}`),
    enabled: !!schemeId && !!yearOfStudy,
  });

  const { data: subjects, isFetching: loadingSubjects } = useQuery({
    queryKey: ['setup-subjects', groupId, yearOfStudy, semester],
    queryFn: () => api.get<SubjectsResponse>(
      `/academics/subjects?groupId=${groupId}&yearOfStudy=${yearOfStudy}${semester ? `&semester=${semester}` : ''}`
    ),
    enabled: !!groupId && !!yearOfStudy,
  });

  const selectedYear = bootstrap?.years.find((y) => y.value === yearOfStudy);
  const needsSemester = (selectedYear?.semesters.length || 0) > 1;
  // With one scheme the chooser is pointless, so it is hidden and the numbering
  // of the remaining steps closes up behind it.
  const multipleSchemes = (bootstrap?.schemes.length || 0) > 1;
  const stepNumber = (offset: number) => (multipleSchemes ? 2 : 1) + offset;

  const save = useMutation({
    mutationFn: () => api.put<{ user: typeof user }>('/auth/preferences', {
      schemeId, yearOfStudy, groupId, semester, electives,
    }),
    onSuccess: (data) => {
      if (data.user) setUser(data.user);
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      navigate('/dashboard', { replace: true });
    },
    onError: (error) => setMessage(error instanceof ApiError ? error.message : 'Could not save your preferences.'),
  });

  // ── Each setter clears the choices below it ──
  const chooseScheme = (id: string) => { setSchemeId(id); setYearOfStudy(null); setGroupId(''); setSemester(null); setElectives([]); };
  const chooseYear = (year: number) => { setYearOfStudy(year); setGroupId(''); setSemester(null); setElectives([]); };
  // chooseScheme stays for the multi-scheme case; with one scheme it never fires.
  const chooseGroup = (id: string) => { setGroupId(id); setSemester(null); setElectives([]); };
  const chooseSemester = (value: number) => { setSemester(value); setElectives([]); };

  const canSave = !!schemeId && !!yearOfStudy && !!groupId && (!needsSemester || !!semester);

  return (
    <Page className="max-w-3xl">
      <PageHeader
        title={user?.preferences?.completedSetup ? 'Change your academic details' : 'Set up your subjects'}
        description="Your dashboard will show these subjects every time you sign in. You can still browse any other branch without changing this."
      />

      {message && <Alert tone="danger" className="mb-4">{message}</Alert>}

      <div className="space-y-4">
        {/* Step 1 — year of study. Asked first, because it is the thing a
            student knows for certain about themselves. */}
        <Step index={1} title="Year of study" complete={!!yearOfStudy}>
          <div className="flex flex-wrap gap-2">
            {bootstrap?.years.map((year) => (
              <Choice key={year.value} selected={yearOfStudy === year.value} onClick={() => chooseYear(year.value)}>
                {year.label}
              </Choice>
            )) || <Skeleton className="h-10 w-48" />}
          </div>
        </Step>

        {/* Step 2 — scheme, shown ONLY when more than one applies. With a
            single scheme it is chosen automatically and never asked about. */}
        {yearOfStudy && multipleSchemes && (
          <Step index={2} title="Scheme" complete={!!schemeId}>
            <div className="flex flex-wrap gap-2">
              {bootstrap?.schemes.map((scheme) => (
                <Choice key={scheme.id} selected={schemeId === scheme.id} onClick={() => chooseScheme(scheme.id)}>
                  {scheme.name}
                  {scheme.isCurrent && <Badge tone="accent" className="ml-1.5">Current</Badge>}
                </Choice>
              ))}
            </div>
          </Step>
        )}

        {/* Step 3 — cycle, branch or cluster */}
        {yearOfStudy && schemeId && (
          <Step
            index={stepNumber(1)}
            title={yearOfStudy === 1 ? 'Cycle' : 'Branch or cluster'}
            complete={!!groupId}
            hint={yearOfStudy === 1 ? 'Which cycle you take first depends on your branch, so pick the one you are in now.' : undefined}
          >
            {!groups ? (
              <div className="flex gap-2"><Skeleton className="h-10 w-40" /><Skeleton className="h-10 w-40" /></div>
            ) : groups.groups.length === 0 ? (
              <Alert tone="neutral">No options are catalogued for that year yet.</Alert>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {groups.groups.map((group) => (
                  <Choice key={group.id} selected={groupId === group.id} onClick={() => chooseGroup(group.id)} className="items-start justify-between gap-3 py-2.5">
                    <span className="min-w-0 text-left">
                      <span className="block leading-snug">{group.label}</span>
                      {!group.isCatalogued && <span className="block text-2xs font-normal text-ink-faint">No subject list yet</span>}
                    </span>
                    {group.isCatalogued
                      ? <Badge tone="verified">Catalogued</Badge>
                      : <Badge tone="warn">Empty</Badge>}
                  </Choice>
                ))}
              </div>
            )}
          </Step>
        )}

        {/* Step 4 — semester */}
        {groupId && needsSemester && (
          <Step index={stepNumber(2)} title="Semester" complete={!!semester}>
            <div className="flex flex-wrap gap-2">
              {selectedYear?.semesters.map((value) => (
                <Choice key={value} selected={semester === value} onClick={() => chooseSemester(value)}>
                  Semester {value}
                </Choice>
              ))}
            </div>
          </Step>
        )}

        {/* Step 5 — electives */}
        {groupId && (!needsSemester || semester) && (
          <Step index={stepNumber(needsSemester ? 3 : 2)} title="Your elective choices" complete hint="Pick only the ones you actually take. You can change these later.">
            {loadingSubjects && <Skeleton className="h-20 w-full" />}
            {subjects && !subjects.catalogueAvailable && (
              <Alert tone="warn" title="No verified subject list for this combination">
                {subjects.catalogueNote} You can still save this selection and browse elsewhere.
              </Alert>
            )}
            {subjects?.electives.map((family) => (
              <div key={family.value} className="mb-4 last:mb-0">
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-faint">{family.label}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {family.options.map((option) => {
                    const chosen = electives.includes(option.id);
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setElectives((prev) => (chosen ? prev.filter((id) => id !== option.id) : [...prev, option.id]))}
                        className={cn(
                          'flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm transition-colors',
                          chosen ? 'border-accent bg-accent-soft text-accent' : 'border-line-strong bg-surface text-ink hover:bg-surface-sunken'
                        )}
                        aria-pressed={chosen}
                      >
                        <span className="min-w-0 truncate">{option.name}</span>
                        {chosen && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            {subjects && subjects.electives.length === 0 && subjects.catalogueAvailable && (
              <p className="text-sm text-ink-muted">This selection has no elective choices. Every subject is taken by everyone.</p>
            )}
          </Step>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button onClick={() => save.mutate()} disabled={!canSave} loading={save.isPending}>
          Save and continue
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
        {!canSave && (
          <p className="text-xs text-ink-muted">
            {!yearOfStudy ? 'Choose your year of study to continue.'
              : !groupId ? 'Choose your branch or cycle to continue.'
              : 'Choose your semester to continue.'}
          </p>
        )}
      </div>

      <p className="mt-6 flex items-start gap-2 text-xs text-ink-faint">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Your selection is saved to your account rather than to this browser, so it follows you to any device.
      </p>
    </Page>
  );
}

function Step({ index, title, complete, hint, children }: { index: number; title: string; complete?: boolean; hint?: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardBody className="pt-5">
        <div className="mb-3 flex items-center gap-2">
          <span className={cn(
            'flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold',
            complete ? 'bg-accent text-accent-contrast' : 'bg-surface-sunken text-ink-muted'
          )}>
            {complete ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : index}
          </span>
          <h2 className="text-sm font-semibold text-ink">{title}</h2>
        </div>
        {hint && <p className="mb-3 text-xs text-ink-muted">{hint}</p>}
        {children}
      </CardBody>
    </Card>
  );
}

function Choice({ selected, onClick, children, className }: { selected: boolean; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        'inline-flex min-h-10 items-center gap-1.5 rounded-md border px-3 py-2 text-sm font-medium transition-colors',
        selected ? 'border-accent bg-accent-soft text-accent' : 'border-line-strong bg-surface text-ink hover:bg-surface-sunken',
        className
      )}
    >
      {children}
    </button>
  );
}
