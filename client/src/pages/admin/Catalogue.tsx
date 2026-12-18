import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Save, BookOpen, Check, Info } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import type { AcademicGroup, Scheme, Subject, Unit } from '@/lib/types';
import {
  Page, PageHeader, Card, CardBody, Button, Field, Input, Select, Alert, Badge, Skeleton, EmptyState,
} from '@/components/ui';
import { ErrorState } from '@/pages/Status';

interface Bootstrap { schemes: Scheme[]; years: { value: number; label: string; semesters: number[] }[] }

/**
 * Catalogue editing. Only an administrator reaches this page, and the API
 * refuses the same calls from anyone else regardless.
 *
 * The main job here is filling in real unit titles, which the seed leaves as
 * placeholders because they were not confirmed against an official syllabus.
 */
export function AdminCataloguePage() {
  const queryClient = useQueryClient();
  const [schemeId, setSchemeId] = useState('');
  const [yearOfStudy, setYearOfStudy] = useState<number | null>(null);
  const [groupId, setGroupId] = useState('');
  const [semester, setSemester] = useState<number | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'accent' | 'danger'; text: string } | null>(null);

  const { data: bootstrap } = useQuery({ queryKey: ['bootstrap'], queryFn: () => api.get<Bootstrap>('/academics/bootstrap'), staleTime: 300_000 });

  useEffect(() => {
    if (!schemeId && bootstrap?.schemes.length) setSchemeId((bootstrap.schemes.find((s) => s.isCurrent) || bootstrap.schemes[0]).id);
  }, [bootstrap, schemeId]);

  const { data: groups } = useQuery({
    queryKey: ['groups', schemeId, yearOfStudy],
    queryFn: () => api.get<{ groups: AcademicGroup[] }>(`/academics/groups?schemeId=${schemeId}&yearOfStudy=${yearOfStudy}`),
    enabled: !!schemeId && !!yearOfStudy,
  });

  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['admin-catalogue', groupId, yearOfStudy, semester],
    queryFn: () => api.get<{ subjects: Subject[]; catalogueAvailable: boolean; catalogueNote: string }>(
      `/academics/subjects?groupId=${groupId}&yearOfStudy=${yearOfStudy}${semester ? `&semester=${semester}` : ''}`
    ),
    enabled: !!groupId && !!yearOfStudy,
  });

  const selectedYear = bootstrap?.years.find((y) => y.value === yearOfStudy);

  if (error) return <Page><ErrorState error={error} onRetry={refetch} /></Page>;

  return (
    <Page>
      <PageHeader
        title="Academic catalogue"
        description="Subjects and units. Students cannot change any of this; the API refuses their requests."
      />

      {message && <Alert tone={message.tone} className="mb-4">{message.text}</Alert>}

      <Alert tone="neutral" className="mb-6">
        <span className="flex items-start gap-2">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Units seeded as “Unit 1”, “Unit 2” and so on have <strong className="text-ink">unconfirmed titles</strong>:
            the scheme document gave unit counts but not titles. Replace them with the real titles
            from the syllabus and they stop being flagged.
          </span>
        </span>
      </Alert>

      <div className="mb-6 grid gap-3 rounded-lg border-1.5 border-line-strong shadow-card bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Scheme" htmlFor="cat-scheme">
          <Select id="cat-scheme" value={schemeId} onChange={(e) => { setSchemeId(e.target.value); setYearOfStudy(null); setGroupId(''); setSemester(null); }}>
            {bootstrap?.schemes.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </Field>
        <Field label="Year" htmlFor="cat-year">
          <Select id="cat-year" value={yearOfStudy ?? ''} onChange={(e) => { setYearOfStudy(Number(e.target.value) || null); setGroupId(''); setSemester(null); }}>
            <option value="">Choose a year</option>
            {bootstrap?.years.map((y) => <option key={y.value} value={y.value}>{y.label}</option>)}
          </Select>
        </Field>
        <Field label="Branch or cycle" htmlFor="cat-group">
          <Select id="cat-group" value={groupId} disabled={!yearOfStudy} onChange={(e) => { setGroupId(e.target.value); setSemester(null); }}>
            <option value="">{yearOfStudy ? 'Choose one' : 'Pick a year first'}</option>
            {groups?.groups.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
          </Select>
        </Field>
        <Field label="Semester" htmlFor="cat-semester">
          <Select id="cat-semester" value={semester ?? ''} disabled={!groupId} onChange={(e) => setSemester(Number(e.target.value) || null)}>
            <option value="">All</option>
            {selectedYear?.semesters.map((value) => <option key={value} value={value}>Semester {value}</option>)}
          </Select>
        </Field>
      </div>

      {!groupId && <EmptyState icon={<BookOpen className="h-8 w-8" />} title="Choose a year and branch" description="Pick a selection above to edit its subjects." />}

      {groupId && isPending && <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20 w-full" />)}</div>}

      {data && !data.catalogueAvailable && (
        <Alert tone="warn" title="No verified subject list for this combination">{data.catalogueNote}</Alert>
      )}

      {data && data.subjects.length > 0 && (
        <ul className="space-y-3">
          {data.subjects.map((subject) => (
            <li key={subject.id}>
              <SubjectRow
                subject={subject}
                expanded={editing === subject.id}
                onToggle={() => setEditing(editing === subject.id ? null : subject.id)}
                onSaved={(text) => {
                  setMessage({ tone: 'accent', text });
                  void queryClient.invalidateQueries({ queryKey: ['admin-catalogue'] });
                  void queryClient.invalidateQueries({ queryKey: ['subject', subject.id] });
                  setEditing(null);
                }}
                onError={(text) => setMessage({ tone: 'danger', text })}
              />
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}

function SubjectRow({
  subject, expanded, onToggle, onSaved, onError,
}: { subject: Subject; expanded: boolean; onToggle: () => void; onSaved: (message: string) => void; onError: (message: string) => void }) {
  const { data: detail } = useQuery({
    queryKey: ['subject', subject.id],
    queryFn: () => api.get<{ subject: Subject }>(`/academics/subjects/${subject.id}`),
    enabled: expanded,
  });

  const [units, setUnits] = useState<Unit[]>([]);
  const [name, setName] = useState(subject.name);
  const [code, setCode] = useState(subject.code);

  useEffect(() => {
    if (detail?.subject.units) setUnits(detail.subject.units);
    if (detail?.subject) { setName(detail.subject.name); setCode(detail.subject.code); }
  }, [detail]);

  const save = useMutation({
    mutationFn: () => api.patch(`/admin/subjects/${subject.id}`, {
      name,
      code,
      // Sending a title marks it verified, so the placeholder flag clears.
      units: units.map((u) => ({ id: u.id, number: u.number, name: u.name, titleVerified: u.name !== `Unit ${u.number}` })),
    }),
    onSuccess: () => onSaved(`${name} updated.`),
    onError: (error) => onError(error instanceof ApiError ? error.message : 'Could not save that subject.'),
  });

  const unconfirmed = (detail?.subject.units || subject.units || []).filter((u) => !u.titleVerified).length;

  return (
    <Card>
      <CardBody className="pt-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium text-ink">{subject.name}</span>
              {subject.code && <span className="font-mono text-2xs text-ink-faint">{subject.code}</span>}
              {subject.electiveGroup !== 'core' && <Badge tone="accent" className="uppercase">{subject.electiveGroup}</Badge>}
              {subject.syllabusVerified
                ? <Badge tone="verified">Syllabus confirmed</Badge>
                : <Badge tone="warn">Syllabus unconfirmed</Badge>}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              {subject.unitCount} units · {subject.materialCount} materials
              {unconfirmed > 0 && <span className="text-warn"> · {unconfirmed} placeholder title(s)</span>}
            </p>
            {subject.source && <p className="mt-0.5 text-2xs text-ink-faint">Source: {subject.source}</p>}
          </div>
          <Button size="sm" variant={expanded ? 'ghost' : 'secondary'} onClick={onToggle}>
            {expanded ? 'Close' : 'Edit units'}
          </Button>
        </div>

        {expanded && (
          <div className="mt-4 space-y-4 border-t border-line pt-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Subject name" htmlFor={`name-${subject.id}`}>
                <Input id={`name-${subject.id}`} value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
              <Field label="Course code" htmlFor={`code-${subject.id}`}>
                <Input id={`code-${subject.id}`} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
              </Field>
            </div>

            {!detail && <Skeleton className="h-24 w-full" />}

            {units.length > 0 && (
              <div>
                <p className="mb-2 text-sm font-medium text-ink">Unit titles</p>
                <ul className="space-y-2">
                  {units.map((unit, index) => (
                    <li key={unit.id} className="flex items-center gap-2">
                      <span className="w-14 shrink-0 text-xs text-ink-muted">Unit {unit.number}</span>
                      <Input
                        value={unit.name}
                        aria-label={`Title for unit ${unit.number}`}
                        onChange={(e) => {
                          const next = [...units];
                          next[index] = { ...unit, name: e.target.value };
                          setUnits(next);
                        }}
                      />
                      {unit.titleVerified
                        ? <Check className="h-4 w-4 shrink-0 text-verified" aria-label="Title confirmed" />
                        : <span className="shrink-0 text-2xs text-ink-faint">placeholder</span>}
                      {unit.materialCount > 0 && <Badge tone="neutral" className="shrink-0">{unit.materialCount}</Badge>}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-2xs text-ink-faint">
                  A unit holding material cannot be deleted. Renaming one updates every material filed under it.
                </p>
              </div>
            )}

            <Button size="sm" onClick={() => save.mutate()} loading={save.isPending}>
              <Save className="h-4 w-4" aria-hidden="true" />
              Save changes
            </Button>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
