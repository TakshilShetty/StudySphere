import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  UploadCloud, FileText, X, Check, AlertTriangle, ChevronRight, Info, Loader2,
} from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import type { AcademicGroup, Category, Scheme, Subject } from '@/lib/types';
import {
  Page, PageHeader, Card, CardBody, Button, Field, Input, Textarea, Select,
  Alert, Badge, Skeleton,
} from '@/components/ui';
import { cn, formatBytes } from '@/lib/utils';

interface Bootstrap {
  schemes: Scheme[];
  years: { value: number; label: string; semesters: number[] }[];
  categories: Category[];
}

interface SubjectsResponse {
  group: AcademicGroup;
  catalogueAvailable: boolean;
  catalogueNote: string;
  subjects: Subject[];
  electives: { value: string; label: string; options: Subject[] }[];
}

interface Checklist {
  checklist: { key: string; label: string }[];
  categories: Category[];
  note: string;
  maxFileSizeMb: number;
  acceptedTypes: string[];
}

const MAX_STEP = 8;

/**
 * Guided upload (brief §9).
 *
 * Each selection resets everything below it, unavailable choices are disabled
 * rather than hidden, and when the page is opened from a unit the academic path
 * is prefilled. The server re-validates the whole path from stored ids, so none
 * of this is trusted as a security boundary.
 */
export function UploadPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();

  const prefillSubject = params.get('subjectId') || '';
  const prefillUnit = params.get('unitId') || '';
  const prefillCategory = params.get('category') || '';

  const [schemeId, setSchemeId] = useState('');
  const [yearOfStudy, setYearOfStudy] = useState<number | null>(null);
  const [groupId, setGroupId] = useState('');
  const [semester, setSemester] = useState<number | null>(null);
  const [subjectId, setSubjectId] = useState(prefillSubject);
  const [unitId, setUnitId] = useState(prefillUnit);
  const [category, setCategory] = useState(prefillCategory);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState('');
  const [examSession, setExamSession] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);

  const { data: bootstrap } = useQuery({ queryKey: ['bootstrap'], queryFn: () => api.get<Bootstrap>('/academics/bootstrap'), staleTime: 300_000 });
  const { data: checklist } = useQuery({ queryKey: ['upload-checklist'], queryFn: () => api.get<Checklist>('/materials/upload-checklist'), staleTime: 300_000 });

  // When opened from a unit, load that subject and fill the path upwards.
  const { data: prefilled } = useQuery({
    queryKey: ['subject', prefillSubject],
    queryFn: () => api.get<{ subject: Subject }>(`/academics/subjects/${prefillSubject}`),
    enabled: !!prefillSubject,
  });

  useEffect(() => {
    if (prefilled?.subject) {
      const s = prefilled.subject;
      setSchemeId(s.schemeId);
      setYearOfStudy(s.yearOfStudy);
      setGroupId(s.groupId);
      setSemester(s.semester);
      setSubjectId(s.id);
    }
  }, [prefilled]);

  useEffect(() => {
    if (!schemeId && !prefillSubject && bootstrap?.schemes.length) {
      setSchemeId((bootstrap.schemes.find((s) => s.isCurrent) || bootstrap.schemes[0]).id);
    }
  }, [bootstrap, schemeId, prefillSubject]);

  const { data: groups } = useQuery({
    queryKey: ['groups', schemeId, yearOfStudy],
    queryFn: () => api.get<{ groups: AcademicGroup[] }>(`/academics/groups?schemeId=${schemeId}&yearOfStudy=${yearOfStudy}`),
    enabled: !!schemeId && !!yearOfStudy,
  });

  const { data: subjects } = useQuery({
    queryKey: ['upload-subjects', groupId, yearOfStudy, semester],
    queryFn: () => api.get<SubjectsResponse>(`/academics/subjects?groupId=${groupId}&yearOfStudy=${yearOfStudy}${semester ? `&semester=${semester}` : ''}`),
    enabled: !!groupId && !!yearOfStudy,
  });

  const { data: subjectDetail } = useQuery({
    queryKey: ['subject', subjectId],
    queryFn: () => api.get<{ subject: Subject }>(`/academics/subjects/${subjectId}`),
    enabled: !!subjectId,
  });

  const allSubjects = useMemo(() => {
    if (!subjects) return [] as Subject[];
    return [...subjects.subjects].sort((a, b) => a.name.localeCompare(b.name));
  }, [subjects]);

  const units = subjectDetail?.subject.units || [];
  const selectedYear = bootstrap?.years.find((y) => y.value === yearOfStudy);
  const needsSemester = (selectedYear?.semesters.length || 0) > 1;

  // ── Cascading resets: changing a parent clears everything below it ──
  const chooseScheme = (value: string) => { setSchemeId(value); setYearOfStudy(null); setGroupId(''); setSemester(null); setSubjectId(''); setUnitId(''); };
  const chooseYear = (value: number | null) => { setYearOfStudy(value); setGroupId(''); setSemester(null); setSubjectId(''); setUnitId(''); };
  const chooseGroup = (value: string) => { setGroupId(value); setSemester(null); setSubjectId(''); setUnitId(''); };
  const chooseSemester = (value: number | null) => { setSemester(value); setSubjectId(''); setUnitId(''); };
  const chooseSubject = (value: string) => { setSubjectId(value); setUnitId(''); };

  // Duplicate warning before the file is even attached.
  const duplicateCheck = useQuery({
    queryKey: ['duplicate', subjectId, unitId, category, title],
    queryFn: () => api.post<{ warnings: string[]; hasExact: boolean }>('/materials/check-duplicate', { subjectId, unitId, category, title }),
    enabled: !!subjectId && !!unitId && !!category && title.trim().length > 4,
    staleTime: 10_000,
  });

  const complete = {
    year: !!yearOfStudy,
    group: !!groupId,
    semester: !needsSemester || !!semester,
    subject: !!subjectId,
    unit: !!unitId,
    category: !!category,
    details: title.trim().length >= 3,
    file: !!file,
  };
  const stepsDone = Object.values(complete).filter(Boolean).length;
  const canSubmit = Object.values(complete).every(Boolean) && confirmed && !progress;

  function pickFile(next: File | null) {
    setErrors((prev) => ({ ...prev, file: '' }));
    if (!next) { setFile(null); return; }
    const maxBytes = (checklist?.maxFileSizeMb || 20) * 1024 * 1024;
    const extension = next.name.split('.').pop()?.toLowerCase() || '';
    if (!['pdf', 'docx', 'pptx'].includes(extension)) {
      setErrors((prev) => ({ ...prev, file: 'Only PDF, Word (.docx) and PowerPoint (.pptx) files are accepted.' }));
      return;
    }
    if (next.size > maxBytes) {
      setErrors((prev) => ({ ...prev, file: `That file is ${formatBytes(next.size)}. The limit is ${checklist?.maxFileSizeMb || 20} MB.` }));
      return;
    }
    setFile(next);
    if (!title.trim()) setTitle(next.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 150));
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    pickFile(event.dataTransfer.files?.[0] || null);
  }

  /**
   * Submits with XMLHttpRequest rather than fetch, because only XHR reports
   * upload progress and can be cancelled mid-transfer.
   */
  const submit = useMutation({
    mutationFn: () => new Promise<{ material: { id: string } }>((resolve, reject) => {
      const body = new FormData();
      body.append('title', title.trim());
      body.append('description', description.trim());
      body.append('category', category);
      body.append('subjectId', subjectId);
      body.append('unitId', unitId);
      if (examSession) body.append('examSession', examSession);
      if (tags.trim()) body.append('tags', tags.trim());
      body.append('file', file!);

      const xhr = new XMLHttpRequest();
      xhrRef.current = xhr;
      xhr.open('POST', '/api/materials');
      const token = localStorage.getItem('studysphere.token');
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) setProgress(Math.round((event.loaded / event.total) * 100));
      };
      xhr.onload = () => {
        xhrRef.current = null;
        setProgress(null);
        let payload: any = null;
        try { payload = JSON.parse(xhr.responseText); } catch { /* non-JSON error page */ }
        if (xhr.status >= 200 && xhr.status < 300) resolve(payload?.data);
        else reject(new ApiError(payload?.message || 'The upload failed.', xhr.status, payload?.errors, payload));
      };
      xhr.onerror = () => { xhrRef.current = null; setProgress(null); reject(new ApiError('The upload could not reach StudySphere. Check your connection.', 0)); };
      xhr.onabort = () => { xhrRef.current = null; setProgress(null); reject(new ApiError('Upload cancelled.', 0)); };
      setProgress(0);
      xhr.send(body);
    }),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['my-uploads'] });
      void queryClient.invalidateQueries({ queryKey: ['subject', subjectId] });
      navigate(`/materials/${data.material.id}`, { replace: true });
    },
    onError: (error) => {
      if (error instanceof ApiError) {
        setMessage(error.message);
        setErrors(error.errors || {});
      } else {
        setMessage('The upload failed. Please try again.');
      }
    },
  });

  return (
    <Page className="max-w-3xl">
      <PageHeader
        title="Upload study material"
        description="Choose where it belongs, then attach the file. A Senior Verifier reviews every submission before it carries a badge."
      />

      <div className="mb-6 flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={stepsDone} aria-valuemin={0} aria-valuemax={MAX_STEP} aria-label="Upload progress">
          <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${(stepsDone / MAX_STEP) * 100}%` }} />
        </div>
        <span className="shrink-0 text-xs tabular-nums text-ink-muted">{stepsDone} of {MAX_STEP}</span>
      </div>

      {message && <Alert tone="danger" className="mb-4" title="The upload could not be accepted">{message}</Alert>}

      <div className="space-y-4">
        {/* ── Academic path ── */}
        <Card>
          <CardBody className="space-y-4 pt-5">
            <h2 className="text-sm font-semibold text-ink">Where does this belong?</h2>

            <div className="grid gap-4 sm:grid-cols-2">
              {/* Shown only when more than one scheme exists. */}
              {(bootstrap?.schemes.length || 0) > 1 && (
                <Field label="Scheme" htmlFor="up-scheme" required>
                  <Select id="up-scheme" value={schemeId} onChange={(e) => chooseScheme(e.target.value)}>
                    {bootstrap?.schemes.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </Select>
                </Field>
              )}

              <Field label="Year of study" htmlFor="up-year" required error={errors.yearOfStudy}>
                <Select id="up-year" value={yearOfStudy ?? ''} onChange={(e) => chooseYear(Number(e.target.value) || null)}>
                  <option value="">Choose a year</option>
                  {bootstrap?.years.map((y) => <option key={y.value} value={y.value}>{y.label}</option>)}
                </Select>
              </Field>

              <Field label={yearOfStudy === 1 ? 'Cycle' : 'Branch or cluster'} htmlFor="up-group" required error={errors.groupId}>
                <Select id="up-group" value={groupId} disabled={!yearOfStudy} onChange={(e) => chooseGroup(e.target.value)}>
                  <option value="">{yearOfStudy ? 'Choose one' : 'Pick a year first'}</option>
                  {groups?.groups.map((g) => (
                    <option key={g.id} value={g.id} disabled={!g.isCatalogued}>
                      {g.label}{!g.isCatalogued ? ' — no subject list yet' : ''}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="Semester" htmlFor="up-semester" required={needsSemester} error={errors.semester}>
                <Select id="up-semester" value={semester ?? ''} disabled={!groupId || !needsSemester} onChange={(e) => chooseSemester(Number(e.target.value) || null)}>
                  <option value="">{needsSemester ? 'Choose a semester' : 'Not applicable'}</option>
                  {selectedYear?.semesters.map((value) => <option key={value} value={value}>Semester {value}</option>)}
                </Select>
              </Field>
            </div>

            {subjects && !subjects.catalogueAvailable && (
              <Alert tone="warn" title="No verified subject list for this combination">
                {subjects.catalogueNote} You cannot upload here until an administrator adds the subjects.
              </Alert>
            )}

            <Field label="Subject" htmlFor="up-subject" required error={errors.subjectId}>
              <Select id="up-subject" value={subjectId} disabled={!allSubjects.length} onChange={(e) => chooseSubject(e.target.value)}>
                <option value="">{allSubjects.length ? 'Choose a subject' : 'Complete the steps above first'}</option>
                {allSubjects.map((s) => (
                  <option key={s.id} value={s.id} disabled={s.unitCount === 0}>
                    {s.name}{s.code ? ` (${s.code})` : ''}{s.unitCount === 0 ? ' — lab course, no units' : ''}
                  </option>
                ))}
              </Select>
            </Field>

            <Field
              label="Unit"
              htmlFor="up-unit"
              required
              error={errors.unitId}
              hint="Every material belongs to a unit, including previous year questions."
            >
              <Select id="up-unit" value={unitId} disabled={!units.length} onChange={(e) => setUnitId(e.target.value)}>
                <option value="">{subjectId ? (units.length ? 'Choose a unit' : 'This subject has no units') : 'Choose a subject first'}</option>
                {units.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    Unit {unit.number}{unit.name && unit.name !== `Unit ${unit.number}` ? ` — ${unit.name}` : ''}
                    {unit.materialCount ? ` (${unit.materialCount} already)` : ' (empty)'}
                  </option>
                ))}
              </Select>
            </Field>
          </CardBody>
        </Card>

        {/* ── Category ── */}
        <Card>
          <CardBody className="pt-5">
            <h2 className="mb-1 text-sm font-semibold text-ink">What kind of material is this?</h2>
            <p className="mb-3 text-xs text-ink-muted">Pick one. The file format is separate: a PDF can be any of these.</p>
            {errors.category && <p className="mb-2 text-xs text-danger" role="alert">{errors.category}</p>}
            <div className="grid gap-2 sm:grid-cols-2">
              {(checklist?.categories || bootstrap?.categories || []).map((entry) => (
                <button
                  key={entry.value}
                  type="button"
                  onClick={() => setCategory(entry.value)}
                  aria-pressed={category === entry.value}
                  className={cn(
                    'flex min-h-10 items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm font-medium transition-colors',
                    category === entry.value ? 'border-accent bg-accent-soft text-accent' : 'border-line-strong bg-surface text-ink hover:bg-surface-sunken'
                  )}
                >
                  {entry.label}
                  {category === entry.value && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                </button>
              ))}
            </div>
          </CardBody>
        </Card>

        {/* ── Details ── */}
        <Card>
          <CardBody className="space-y-4 pt-5">
            <h2 className="text-sm font-semibold text-ink">Describe it</h2>

            <Field label="Title" htmlFor="up-title" required error={errors.title} hint="What a classmate would search for.">
              <Input id="up-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} invalid={!!errors.title} />
            </Field>

            <Field label="Description" htmlFor="up-description" error={errors.description} hint="Which topics it covers. Twenty characters or more passes the completeness check.">
              <Textarea id="up-description" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1200} />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Tags" htmlFor="up-tags" hint="Comma separated. Optional.">
                <Input id="up-tags" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="paging, page replacement" />
              </Field>
              <Field
                label="Exam session"
                htmlFor="up-session"
                hint="For a question paper, e.g. 2024-25. Not your year of study."
                error={errors.examSession}
              >
                <Input id="up-session" value={examSession} onChange={(e) => setExamSession(e.target.value)} placeholder="2024-25" invalid={!!errors.examSession} />
              </Field>
            </div>

            {duplicateCheck.data?.warnings.length ? (
              <Alert tone="warn" title="This may already exist">
                <ul className="list-inside list-disc space-y-0.5">
                  {duplicateCheck.data.warnings.map((warning) => <li key={warning}>{warning}</li>)}
                </ul>
              </Alert>
            ) : null}
          </CardBody>
        </Card>

        {/* ── File ── */}
        <Card>
          <CardBody className="pt-5">
            <h2 className="mb-1 text-sm font-semibold text-ink">Attach the file</h2>
            <p className="mb-3 text-xs text-ink-muted">
              PDF, Word (.docx) or PowerPoint (.pptx), up to {checklist?.maxFileSizeMb || 20} MB. The file's real contents are checked, not just its name.
            </p>

            {file ? (
              <div className="flex items-center gap-3 rounded-md border-1.5 border-line bg-surface-sunken p-3">
                <FileText className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">{file.name}</p>
                  <p className="text-xs text-ink-muted">{formatBytes(file.size)}</p>
                </div>
                {progress === null && (
                  <Button variant="ghost" size="icon" onClick={() => setFile(null)} aria-label="Remove the attached file">
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>
            ) : (
              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={onDrop}
                className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed border-line-strong bg-surface-sunken px-4 py-8 text-center transition-colors hover:border-accent hover:bg-accent-soft/40"
              >
                <UploadCloud className="h-7 w-7 text-ink-faint" aria-hidden="true" />
                <span className="text-sm font-medium text-ink">Drop a file here, or choose one</span>
                <span className="text-xs text-ink-muted">PDF, DOCX or PPTX</span>
                <input
                  type="file"
                  accept=".pdf,.docx,.pptx,application/pdf"
                  className="sr-only"
                  onChange={(e) => pickFile(e.target.files?.[0] || null)}
                />
              </label>
            )}

            {errors.file && <p className="mt-2 flex items-start gap-1.5 text-xs text-danger" role="alert"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />{errors.file}</p>}

            {progress !== null && (
              <div className="mt-3">
                <div className="mb-1 flex items-center justify-between text-xs text-ink-muted">
                  <span className="flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />Uploading… {progress}%</span>
                  <button type="button" onClick={() => xhrRef.current?.abort()} className="font-medium text-danger hover:underline">Cancel</button>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${progress}%` }} />
                </div>
              </div>
            )}
          </CardBody>
        </Card>

        {/* ── Pre-submit checklist ── */}
        {checklist && (
          <Card>
            <CardBody className="pt-5">
              <h2 className="mb-1 text-sm font-semibold text-ink">Before you submit</h2>
              <p className="mb-3 flex items-start gap-1.5 text-xs text-ink-muted">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {checklist.note}
              </p>
              <ul className="mb-4 space-y-1.5">
                {checklist.checklist.map((item) => (
                  <li key={item.key} className="flex items-center gap-2 text-sm text-ink-muted">
                    <Check className="h-3.5 w-3.5 shrink-0 text-ink-faint" aria-hidden="true" />
                    {item.label}
                  </li>
                ))}
              </ul>
              <label className="flex cursor-pointer items-start gap-2.5 rounded-md border-1.5 border-line bg-surface-sunken p-3">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-line-strong text-accent"
                />
                <span className="text-sm text-ink">
                  I have checked that this material belongs to the subject and unit I chose, and that I am allowed to share it.
                </span>
              </label>
            </CardBody>
          </Card>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button onClick={() => submit.mutate()} disabled={!canSubmit} loading={submit.isPending && progress === null} size="lg">
          Submit for review
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
        {!canSubmit && progress === null && (
          <p className="text-xs text-ink-muted">
            {!complete.unit ? 'Choose the unit this belongs to.'
              : !complete.category ? 'Choose one of the four categories.'
              : !complete.details ? 'Add a title.'
              : !complete.file ? 'Attach a file.'
              : 'Tick the confirmation to continue.'}
          </p>
        )}
      </div>

      {!bootstrap && <Skeleton className="mt-4 h-4 w-48" />}

      <p className="mt-6 text-xs text-ink-faint">
        Your upload will be listed immediately and marked{' '}
        <Badge tone="neutral">Pending review</Badge>{' '}
        until a Senior Verifier looks at it.
      </p>
    </Page>
  );
}
