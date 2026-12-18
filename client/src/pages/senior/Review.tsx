import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ShieldCheck, XCircle, AlertTriangle, ArrowLeft, Download, ExternalLink,
  History, Loader2, Info, RefreshCw,
} from 'lucide-react';
import { api, ApiError, fetchFileUrl, downloadMaterial } from '@/lib/api';
import type { Material, VerificationRecord } from '@/lib/types';
import {
  Page, PageHeader, Card, CardBody, Button, Badge, Alert, Skeleton,
  DetailRow, Field, Textarea, StatusChip, VerifiedMark, EmptyState,
} from '@/components/ui';
import { ErrorState } from '@/pages/Status';
import { cn, formatBytes, formatDate, formatRelative } from '@/lib/utils';

interface ReviewResponse {
  material: Material;
  history: VerificationRecord[];
  canDecide: boolean;
  blockedReason: string | null;
  currentRevision: number;
}

type Decision = 'verify' | 'reject' | 'request_changes';

/**
 * The review screen (brief §10).
 *
 * The decision carries the revision number the reviewer actually saw. If the
 * uploader changes the material in the meantime, the server refuses with a 409
 * and this page explains what happened rather than silently approving stale
 * content.
 */
export function SeniorReviewPage() {
  const { materialId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [decision, setDecision] = useState<Decision | null>(null);
  const [comment, setComment] = useState('');
  const [message, setMessage] = useState<{ tone: 'danger' | 'warn' | 'accent'; text: string } | null>(null);
  const [staleRevision, setStaleRevision] = useState(false);

  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['senior-review', materialId],
    queryFn: () => api.get<ReviewResponse>(`/senior/materials/${materialId}`),
    enabled: !!materialId,
  });

  const submit = useMutation({
    mutationFn: () => api.post(`/senior/materials/${materialId}/decision`, {
      decision,
      comment,
      // The revision as loaded on this page; the server compares it with the current one.
      revision: data!.material.revision,
    }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['senior-queue'] });
      void queryClient.invalidateQueries({ queryKey: ['senior-dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['material', materialId] });
      navigate('/senior/queue', { replace: true });
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        if (err.status === 409) {
          setStaleRevision(true);
          setMessage({ tone: 'warn', text: err.message });
        } else {
          setMessage({ tone: 'danger', text: err.message });
        }
      } else {
        setMessage({ tone: 'danger', text: 'Could not record your decision.' });
      }
    },
  });

  if (error) return <Page><ErrorState error={error} onRetry={refetch} context="That submission" /></Page>;

  if (isPending) {
    return (
      <Page>
        <Skeleton className="mb-2 h-8 w-2/3" />
        <Skeleton className="mb-6 h-4 w-1/3" />
        <Skeleton className="h-96 w-full" />
      </Page>
    );
  }

  const { material, history, canDecide, blockedReason } = data;
  const needsComment = decision === 'reject' || decision === 'request_changes';
  const commentTooShort = needsComment && comment.trim().length < 10;
  const alreadyDecided = ['verified', 'rejected'].includes(material.verificationStatus);

  return (
    <Page>
      <PageHeader
        breadcrumb={
          <Link to="/senior/queue" className="inline-flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to the queue
          </Link>
        }
        title={material.title}
        description={`${material.academic.subjectName} · Unit ${material.academic.unitNumber} · ${material.categoryLabel}`}
        action={material.isVerified ? <VerifiedMark size="md" /> : <StatusChip status={material.verificationStatus} />}
      />

      {message && (
        <Alert
          tone={message.tone}
          className="mb-4"
          title={staleRevision ? 'This submission changed while you were reviewing it' : undefined}
          action={staleRevision && (
            <Button size="sm" variant="secondary" onClick={() => { setStaleRevision(false); setMessage(null); void refetch(); }}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Reload the current version
            </Button>
          )}
        >
          {message.text}
        </Alert>
      )}

      {!canDecide && blockedReason && (
        <Alert tone="warn" title="You cannot decide on this one" className="mb-4">
          {blockedReason} Another Senior Verifier needs to review it.
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          <DocumentPane material={material} />

          {material.description && (
            <Card>
              <CardBody className="pt-5">
                <h2 className="mb-2 text-sm font-semibold text-ink">What the uploader wrote</h2>
                <p className="whitespace-pre-line text-sm leading-relaxed text-ink-muted">{material.description}</p>
                {material.tags.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {material.tags.map((tag) => <Badge key={tag} tone="neutral">{tag}</Badge>)}
                  </div>
                )}
              </CardBody>
            </Card>
          )}

          {history.length > 0 && (
            <Card>
              <CardBody className="pt-5">
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink">
                  <History className="h-4 w-4 text-ink-faint" aria-hidden="true" />
                  Past decisions
                </h2>
                <ol className="space-y-3">
                  {history.map((record) => (
                    <li key={record.id} className="border-l-2 border-line pl-3">
                      <p className="text-sm text-ink">
                        <span className="font-medium capitalize">{record.action.replace(/_/g, ' ')}</span>
                        {' · '}
                        <span className="text-ink-muted">revision {record.revision}</span>
                      </p>
                      <p className="text-2xs text-ink-faint">
                        {record.actor.name}{record.actor.role ? ` (${record.actor.role})` : ''} · {formatDate(record.createdAt)}
                      </p>
                      {record.comment && <p className="mt-1 text-xs italic text-ink-muted">“{record.comment}”</p>}
                    </li>
                  ))}
                </ol>
              </CardBody>
            </Card>
          )}
        </div>

        {/* ── Decision panel ── */}
        <aside className="space-y-6">
          <Card>
            <CardBody className="pt-5">
              <h2 className="mb-2 text-sm font-semibold text-ink">Submission</h2>
              <dl className="divide-y divide-line">
                <DetailRow label="Uploader">{material.uploader.name}</DetailRow>
                <DetailRow label="Submitted">{formatDate(material.createdAt)}</DetailRow>
                {material.resubmittedAt && <DetailRow label="Resubmitted">{formatRelative(material.resubmittedAt)}</DetailRow>}
                <DetailRow label="Revision">{material.revision}</DetailRow>
                <DetailRow label="Academic path">
                  {material.academic.groupName} · {material.academic.subjectName} · Unit {material.academic.unitNumber}
                </DetailRow>
                <DetailRow label="Category">{material.categoryLabel}</DetailRow>
                {material.examSession && <DetailRow label="Exam session">{material.examSession}</DetailRow>}
                {material.file && <DetailRow label="File">{material.file.kind.toUpperCase()} · {formatBytes(material.file.size)}{material.file.pageCount ? ` · ${material.file.pageCount} pages` : ''}</DetailRow>}
              </dl>
            </CardBody>
          </Card>

          {material.quality && material.quality.missing.length > 0 && (
            <Alert tone="neutral" title="Automated checks flagged">
              <ul className="mt-1 list-inside list-disc space-y-0.5 text-xs">
                {material.quality.missing.map((item) => <li key={item}>{item}</li>)}
              </ul>
              <p className="mt-2 flex items-start gap-1.5 text-2xs">
                <Info className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                These are completeness checks only. Your judgement on the content is what matters.
              </p>
            </Alert>
          )}

          <Card>
            <CardBody className="space-y-3 pt-5">
              <h2 className="text-sm font-semibold text-ink">Your decision</h2>

              {alreadyDecided && (
                <Alert tone="neutral">
                  This has already been {material.verificationStatus}. Recording the same decision again is refused.
                </Alert>
              )}

              <div className="space-y-2">
                {([
                  { value: 'verify', label: 'Verify', hint: 'The content is accurate and belongs here.', Icon: ShieldCheck, tone: 'verified' },
                  { value: 'request_changes', label: 'Request changes', hint: 'Usable, but something must be fixed first.', Icon: AlertTriangle, tone: 'warn' },
                  { value: 'reject', label: 'Reject', hint: 'Not suitable for this unit at all.', Icon: XCircle, tone: 'danger' },
                ] as const).map(({ value, label, hint, Icon, tone }) => (
                  <button
                    key={value}
                    type="button"
                    disabled={!canDecide}
                    onClick={() => setDecision(value)}
                    aria-pressed={decision === value}
                    className={cn(
                      'flex w-full items-start gap-2.5 rounded-md border px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                      decision === value
                        ? tone === 'verified' ? 'border-verified bg-verified-soft'
                          : tone === 'warn' ? 'border-warn bg-warn-soft'
                          : 'border-danger bg-danger-soft'
                        : 'border-line-strong bg-surface hover:bg-surface-sunken'
                    )}
                  >
                    <Icon
                      className={cn('mt-0.5 h-4 w-4 shrink-0',
                        tone === 'verified' ? 'text-verified' : tone === 'warn' ? 'text-warn' : 'text-danger')}
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-ink">{label}</span>
                      <span className="block text-xs text-ink-muted">{hint}</span>
                    </span>
                  </button>
                ))}
              </div>

              <Field
                label="Feedback for the uploader"
                htmlFor="decision-comment"
                required={needsComment}
                hint={needsComment ? 'At least 10 characters. Say what needs to change, so they can act on it.' : 'Optional for a verification.'}
                error={commentTooShort && comment.length > 0 ? 'Please write at least 10 characters.' : undefined}
              >
                <Textarea
                  id="decision-comment"
                  rows={4}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  maxLength={1200}
                  disabled={!canDecide}
                  invalid={commentTooShort && comment.length > 0}
                  placeholder={
                    decision === 'request_changes' ? 'For example: Unit 4 is missing the page replacement section.'
                      : decision === 'reject' ? 'For example: this is Unit 2 content, not Unit 4.'
                      : 'Anything the uploader should know.'
                  }
                />
              </Field>

              <Button
                className="w-full"
                variant={decision === 'verify' ? 'verified' : decision === 'reject' ? 'danger' : 'primary'}
                disabled={!canDecide || !decision || commentTooShort || staleRevision}
                loading={submit.isPending}
                onClick={() => { setMessage(null); submit.mutate(); }}
              >
                {decision === 'verify' ? 'Mark as Senior Verified'
                  : decision === 'reject' ? 'Reject this submission'
                  : decision === 'request_changes' ? 'Request changes'
                  : 'Choose a decision'}
              </Button>

              <p className="text-2xs text-ink-faint">
                Recorded against revision {material.revision}. The uploader is notified, and the
                decision is kept permanently in the review history.
              </p>
            </CardBody>
          </Card>
        </aside>
      </div>
    </Page>
  );
}

/** The document itself, which is the whole point of this screen. */
function DocumentPane({ material }: { material: Material }) {
  const [url, setUrl] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('loading');

  useEffect(() => {
    if (!material.file || material.file.kind !== 'pdf') { setState('idle'); return undefined; }
    let cancelled = false;
    let objectUrl: string | null = null;

    setState('loading');
    fetchFileUrl(material.id, 'preview')
      .then((next) => {
        if (cancelled) { URL.revokeObjectURL(next); return; }
        objectUrl = next;
        setUrl(next);
        setState('idle');
      })
      .catch(() => setState('error'));

    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [material.id, material.file]);

  if (material.externalLink) {
    return (
      <Card>
        <CardBody className="pt-5">
          <h2 className="mb-2 text-sm font-semibold text-ink">External resource</h2>
          <p className="mb-3 text-sm text-ink-muted">{material.externalLink.note || 'This entry links to material hosted elsewhere, with no file to review here.'}</p>
          <a href={material.externalLink.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-2 text-sm font-medium text-accent hover:underline">
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            Open the link to check it
          </a>
        </CardBody>
      </Card>
    );
  }

  if (!material.file) return null;

  if (material.file.kind !== 'pdf') {
    return (
      <Card>
        <CardBody className="pt-5">
          <EmptyState
            icon={<Download className="h-8 w-8" />}
            title={`Download to review this ${material.file.kind.toUpperCase()}`}
            description="Word and PowerPoint files cannot be shown in the browser. Open it, then come back to record your decision."
            action={
              <Button onClick={() => void downloadMaterial(material.id, material.file!.originalName)}>
                <Download className="h-4 w-4" aria-hidden="true" />
                Download {formatBytes(material.file.size)}
              </Button>
            }
            className="border-none"
          />
        </CardBody>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2">
        <p className="truncate text-xs text-ink-muted">{material.file.originalName}</p>
        <Button size="sm" variant="ghost" onClick={() => void downloadMaterial(material.id, material.file!.originalName)}>
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Download
        </Button>
      </div>

      {state === 'loading' && (
        <div className="flex h-[32rem] items-center justify-center gap-2 text-sm text-ink-muted" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading the document…
        </div>
      )}

      {state === 'error' && (
        <div className="p-5">
          <Alert tone="warn" title="The document could not be loaded">
            Download it instead. If the file is missing from the server, reject the submission and say so, so the uploader can try again.
          </Alert>
        </div>
      )}

      {url && state === 'idle' && (
        <iframe src={url} title={`Document under review: ${material.title}`} className="pdf-frame h-[36rem] w-full border-0 sm:h-[48rem]" />
      )}
    </Card>
  );
}
