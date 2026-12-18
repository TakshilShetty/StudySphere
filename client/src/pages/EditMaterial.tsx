import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, FileText, UploadCloud, X, Save } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import type { Category, Material, Subject } from '@/lib/types';
import { Page, PageHeader, Card, CardBody, Button, Field, Input, Textarea, Select, Alert, Skeleton, StatusChip } from '@/components/ui';
import { ErrorState } from '@/pages/Status';
import { formatBytes } from '@/lib/utils';

/**
 * Edit a material.
 *
 * The page states plainly that changing approved content withdraws the badge,
 * before the change is made rather than after (brief §10).
 */
export function EditMaterialPage() {
  const { materialId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [unitId, setUnitId] = useState('');
  const [tags, setTags] = useState('');
  const [examSession, setExamSession] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');

  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['material', materialId],
    queryFn: () => api.get<{ material: Material }>(`/materials/${materialId}`),
    enabled: !!materialId,
  });

  const { data: subjectData } = useQuery({
    queryKey: ['subject', data?.material.academic.subjectId],
    queryFn: () => api.get<{ subject: Subject }>(`/academics/subjects/${data!.material.academic.subjectId}`),
    enabled: !!data?.material.academic.subjectId,
  });

  const { data: checklist } = useQuery({
    queryKey: ['upload-checklist'],
    queryFn: () => api.get<{ categories: Category[] }>('/materials/upload-checklist'),
    staleTime: 300_000,
  });

  useEffect(() => {
    if (!data) return;
    const m = data.material;
    setTitle(m.title);
    setDescription(m.description);
    setCategory(m.category);
    setUnitId(m.academic.unitId);
    setTags(m.tags.join(', '));
    setExamSession(m.examSession || '');
  }, [data]);

  const save = useMutation({
    mutationFn: () => {
      const body = new FormData();
      body.append('title', title.trim());
      body.append('description', description.trim());
      body.append('category', category);
      body.append('unitId', unitId);
      body.append('tags', tags.trim());
      body.append('examSession', examSession.trim());
      if (file) body.append('file', file);
      return api.patch<{ material: Material }>(`/materials/${materialId}`, body);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['material', materialId] });
      void queryClient.invalidateQueries({ queryKey: ['my-uploads'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      navigate(`/materials/${materialId}`, { replace: true });
    },
    onError: (err) => {
      if (err instanceof ApiError) { setMessage(err.message); setErrors(err.errors || {}); }
      else setMessage('Could not save your changes.');
    },
  });

  if (error) return <Page><ErrorState error={error} onRetry={refetch} context="That material" /></Page>;
  if (isPending) return <Page className="max-w-2xl"><Skeleton className="mb-4 h-8 w-64" /><Skeleton className="h-96 w-full" /></Page>;

  const material = data.material;
  const units = subjectData?.subject.units || [];
  const wasVerified = material.verificationStatus === 'verified';
  const changingUnitOrCategory = unitId !== material.academic.unitId || category !== material.category;
  const materialChange = !!file || title.trim() !== material.title || changingUnitOrCategory;

  return (
    <Page className="max-w-2xl">
      <PageHeader
        title="Edit material"
        description={material.academic.subjectName}
        action={<StatusChip status={material.verificationStatus} />}
      />

      {message && <Alert tone="danger" className="mb-4">{message}</Alert>}

      {material.reviewFeedback && material.verificationStatus !== 'verified' && (
        <Alert tone="warn" title="What the reviewer asked for" className="mb-4">
          {material.reviewFeedback}
        </Alert>
      )}

      {wasVerified && materialChange && (
        <Alert tone="warn" title="This will remove the Senior Verified badge" className="mb-4">
          You are changing content that a Senior Verifier approved. Saving will withdraw the badge
          and put this back in the review queue as a new revision. Editing only the description or
          tags leaves the badge in place.
        </Alert>
      )}

      <Card>
        <CardBody className="space-y-4 pt-5">
          <Field label="Title" htmlFor="edit-title" required error={errors.title}>
            <Input id="edit-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} invalid={!!errors.title} />
          </Field>

          <Field label="Description" htmlFor="edit-description" error={errors.description}>
            <Textarea id="edit-description" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1200} />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Unit" htmlFor="edit-unit" required error={errors.unitId}>
              <Select id="edit-unit" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                {units.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    Unit {unit.number}{unit.name && unit.name !== `Unit ${unit.number}` ? ` — ${unit.name}` : ''}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Category" htmlFor="edit-category" required error={errors.category}>
              <Select id="edit-category" value={category} onChange={(e) => setCategory(e.target.value)}>
                {checklist?.categories.map((entry) => <option key={entry.value} value={entry.value}>{entry.label}</option>)}
              </Select>
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tags" htmlFor="edit-tags" hint="Comma separated.">
              <Input id="edit-tags" value={tags} onChange={(e) => setTags(e.target.value)} />
            </Field>
            <Field label="Exam session" htmlFor="edit-session" error={errors.examSession} hint="For question papers, e.g. 2024-25.">
              <Input id="edit-session" value={examSession} onChange={(e) => setExamSession(e.target.value)} invalid={!!errors.examSession} />
            </Field>
          </div>

          <div>
            <span className="mb-1.5 block text-sm font-medium text-ink">Replace the file</span>
            {material.file && !file && (
              <p className="mb-2 text-xs text-ink-muted">
                Currently: {material.file.originalName} ({formatBytes(material.file.size)}). Leave this alone to keep it.
              </p>
            )}
            {file ? (
              <div className="flex items-center gap-3 rounded-md border border-warn/30 bg-warn-soft p-3">
                <FileText className="h-5 w-5 shrink-0 text-warn" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">{file.name}</p>
                  <p className="text-xs text-ink-muted">{formatBytes(file.size)} · replaces the current file</p>
                </div>
                <Button variant="ghost" size="icon" onClick={() => { setFile(null); if (fileInput.current) fileInput.current.value = ''; }} aria-label="Keep the current file">
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <Button variant="secondary" size="sm" onClick={() => fileInput.current?.click()}>
                <UploadCloud className="h-4 w-4" aria-hidden="true" />
                Choose a replacement
              </Button>
            )}
            <input
              ref={fileInput}
              type="file"
              accept=".pdf,.docx,.pptx"
              className="sr-only"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
            {errors.file && (
              <p className="mt-2 flex items-start gap-1.5 text-xs text-danger" role="alert">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />{errors.file}
              </p>
            )}
          </div>
        </CardBody>
      </Card>

      <div className="mt-5 flex flex-wrap gap-2">
        <Button onClick={() => save.mutate()} loading={save.isPending} disabled={title.trim().length < 3}>
          <Save className="h-4 w-4" aria-hidden="true" />
          Save changes
        </Button>
        <Button variant="ghost" onClick={() => navigate(`/materials/${materialId}`)}>Cancel</Button>
      </div>
    </Page>
  );
}
