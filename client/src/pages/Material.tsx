import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronRight, Download, Bookmark, BookmarkCheck, Flag, Star, Pencil, Trash2,
  ShieldCheck, ExternalLink, FileWarning, History, Loader2,
} from 'lucide-react';
import { api, ApiError, fetchFileUrl, downloadMaterial } from '@/lib/api';
import type { Material, VerificationRecord } from '@/lib/types';
import {
  Page, PageHeader, Card, CardBody, Button, Badge, VerifiedMark, StatusChip,
  Alert, Skeleton, DetailRow, Field, Textarea, Select, EmptyState,
} from '@/components/ui';
import { MaterialCard } from '@/components/MaterialCard';
import { ErrorState } from '@/pages/Status';
import { useSession } from '@/lib/store';
import { formatBytes, formatDate, formatRelative } from '@/lib/utils';

interface MaterialResponse {
  material: Material;
  related: Material[];
  myReview: { rating: number; comment: string } | null;
  isBookmarked: boolean;
  verificationHistory: VerificationRecord[];
}

export function MaterialPage() {
  const { materialId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useSession((s) => s.user);
  const [notice, setNotice] = useState('');

  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['material', materialId],
    queryFn: () => api.get<MaterialResponse>(`/materials/${materialId}`),
    enabled: !!materialId,
  });

  const bookmark = useMutation({
    mutationFn: () => api.post(`/materials/${materialId}/bookmark`),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ['material', materialId] }); void queryClient.invalidateQueries({ queryKey: ['dashboard'] }); },
  });

  const remove = useMutation({
    mutationFn: () => api.delete(`/materials/${materialId}`),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ['my-uploads'] }); navigate('/my-uploads', { replace: true }); },
  });

  if (error) return <Page><ErrorState error={error} onRetry={refetch} context="That material" /></Page>;

  if (isPending) {
    return (
      <Page>
        <Skeleton className="mb-2 h-8 w-2/3" />
        <Skeleton className="mb-6 h-4 w-1/3" />
        <Skeleton className="h-96 w-full" />
      </Page>
    );
  }

  const { material, related, myReview, isBookmarked, verificationHistory } = data;
  const isOwner = user?.id === material.uploader.id;
  const canEdit = isOwner || user?.role === 'admin';

  return (
    <Page>
      <PageHeader
        breadcrumb={
          <nav className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted" aria-label="Breadcrumb">
            <Link to={`/subjects/${material.academic.subjectId}`} className="truncate hover:text-ink">{material.academic.subjectName}</Link>
            <ChevronRight className="h-3 w-3" aria-hidden="true" />
            <Link to={`/subjects/${material.academic.subjectId}/units/${material.academic.unitId}`} className="hover:text-ink">
              Unit {material.academic.unitNumber}
            </Link>
            <ChevronRight className="h-3 w-3" aria-hidden="true" />
            <span>{material.categoryLabel}</span>
          </nav>
        }
        title={material.title}
        action={
          <div className="flex flex-wrap gap-2">
            {material.file && (
              <Button size="sm" onClick={() => void downloadMaterial(material.id, material.file!.originalName)}>
                <Download className="h-4 w-4" aria-hidden="true" />
                Download
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              onClick={() => bookmark.mutate()}
              loading={bookmark.isPending}
              aria-pressed={isBookmarked}
            >
              {isBookmarked ? <BookmarkCheck className="h-4 w-4" aria-hidden="true" /> : <Bookmark className="h-4 w-4" aria-hidden="true" />}
              {isBookmarked ? 'Saved' : 'Save'}
            </Button>
            {canEdit && (
              <Button size="sm" variant="ghost" onClick={() => navigate(`/materials/${material.id}/edit`)}>
                <Pencil className="h-4 w-4" aria-hidden="true" />
                Edit
              </Button>
            )}
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {material.isVerified ? <VerifiedMark size="md" /> : <StatusChip status={material.verificationStatus} />}
        <Badge tone="neutral">{material.categoryLabel}</Badge>
        {material.examSession && <Badge tone="neutral">Exam session {material.examSession}</Badge>}
        {material.isSample && <Badge tone="accent">Sample data</Badge>}
        {material.revision > 1 && <Badge tone="neutral">Revision {material.revision}</Badge>}
      </div>

      {notice && <Alert tone="accent" className="mb-4">{notice}</Alert>}

      {/* The uploader's own feedback from a reviewer. */}
      {isOwner && material.reviewFeedback && material.verificationStatus !== 'verified' && (
        <Alert
          tone={material.verificationStatus === 'rejected' ? 'danger' : 'warn'}
          title={material.verificationStatus === 'rejected' ? 'This was rejected' : 'A Senior Verifier asked for changes'}
          className="mb-6"
          action={<Button size="sm" variant="secondary" onClick={() => navigate(`/materials/${material.id}/edit`)}>Make the changes</Button>}
        >
          {material.reviewFeedback}
        </Alert>
      )}

      {material.verificationStatus === 'pending' && (
        <Alert tone="neutral" className="mb-6">
          This material is waiting for a Senior Verifier. It is listed so people can use it, but it does not carry a badge yet.
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-6">
          {material.description && (
            <Card>
              <CardBody className="pt-5">
                <h2 className="mb-2 text-sm font-semibold text-ink">About this material</h2>
                <p className="whitespace-pre-line text-sm leading-relaxed text-ink-muted">{material.description}</p>
                {material.tags.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {material.tags.map((tag) => <Badge key={tag} tone="neutral">{tag}</Badge>)}
                  </div>
                )}
              </CardBody>
            </Card>
          )}

          {material.externalLink ? (
            <Card>
              <CardBody className="pt-5">
                <h2 className="mb-2 text-sm font-semibold text-ink">External resource</h2>
                <p className="mb-3 text-sm text-ink-muted">{material.externalLink.note || 'This entry links to material hosted elsewhere.'}</p>
                <a
                  href={material.externalLink.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-2 text-sm font-medium text-accent hover:underline"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  Open {material.externalLink.provider || 'the source'}
                </a>
              </CardBody>
            </Card>
          ) : (
            <FilePreview material={material} onNotice={setNotice} />
          )}

          <ReviewsSection materialId={material.id} isOwner={isOwner} myReview={myReview} />

          {verificationHistory.length > 0 && (
            <Card>
              <CardBody className="pt-5">
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink">
                  <History className="h-4 w-4 text-ink-faint" aria-hidden="true" />
                  Review history
                </h2>
                <ol className="space-y-3">
                  {verificationHistory.map((record) => (
                    <li key={record.id} className="border-l-2 border-line pl-3">
                      <p className="text-sm text-ink">
                        <span className="font-medium capitalize">{record.action.replace(/_/g, ' ')}</span>
                        {' · '}
                        <span className="text-ink-muted">revision {record.revision}</span>
                      </p>
                      <p className="text-xs text-ink-muted">
                        {record.actor.name || 'Unknown'}
                        {record.actor.role && ` (${record.actor.role})`}
                        {' · '}
                        {formatDate(record.createdAt)}
                      </p>
                      {record.comment && <p className="mt-1 text-xs italic text-ink-muted">“{record.comment}”</p>}
                    </li>
                  ))}
                </ol>
              </CardBody>
            </Card>
          )}
        </div>

        {/* ── Sidebar ── */}
        <aside className="space-y-6">
          <Card>
            <CardBody className="pt-5">
              <h2 className="mb-2 text-sm font-semibold text-ink">Details</h2>
              <dl className="divide-y divide-line">
                <DetailRow label="Subject">
                  <Link to={`/subjects/${material.academic.subjectId}`} className="text-accent hover:underline">
                    {material.academic.subjectName}
                  </Link>
                  {material.academic.subjectCode && <span className="ml-1 font-mono text-2xs text-ink-faint">{material.academic.subjectCode}</span>}
                </DetailRow>
                <DetailRow label="Unit">
                  <Link to={`/subjects/${material.academic.subjectId}/units/${material.academic.unitId}`} className="text-accent hover:underline">
                    Unit {material.academic.unitNumber}
                  </Link>
                </DetailRow>
                <DetailRow label="Branch">{material.academic.groupName}</DetailRow>
                <DetailRow label="Category">{material.categoryLabel}</DetailRow>
                {material.file && (
                  <>
                    <DetailRow label="File">{material.file.kind.toUpperCase()} · {formatBytes(material.file.size)}</DetailRow>
                    {material.file.pageCount && <DetailRow label="Pages">{material.file.pageCount}</DetailRow>}
                  </>
                )}
                <DetailRow label="Uploaded by">{material.uploader.name}</DetailRow>
                <DetailRow label="Added">{formatDate(material.createdAt)}</DetailRow>
                <DetailRow label="Downloads">{material.stats.downloadCount}</DetailRow>
              </dl>
            </CardBody>
          </Card>

          {/* Reviewer identity, shown on the detail view only. */}
          {material.isVerified && material.verifiedBy && (
            <Card className="border-verified/25 bg-verified-soft">
              <CardBody className="pt-5">
                <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-verified">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  Senior Verified
                </h2>
                <p className="text-sm text-ink-muted">
                  Reviewed by <span className="font-medium text-ink">{material.verifiedBy.name}</span> on {formatDate(material.verifiedBy.at)}.
                </p>
                <p className="mt-2 text-2xs text-ink-muted">
                  The badge applies to revision {material.revision}. If the file or content changes, it is withdrawn and the material goes back for review.
                </p>
              </CardBody>
            </Card>
          )}

          {material.quality && material.quality.missing.length > 0 && (
            <Alert tone="neutral" title="Completeness checks">
              <ul className="mt-1 list-inside list-disc space-y-0.5 text-xs">
                {material.quality.missing.map((item) => <li key={item}>{item}</li>)}
              </ul>
              <p className="mt-2 text-2xs">These checks cover form only, never academic accuracy, and they never grant a badge.</p>
            </Alert>
          )}

          {(material.sourceLabel || material.licenceNote) && (
            <Card>
              <CardBody className="pt-5">
                <h2 className="mb-1 text-sm font-semibold text-ink">Source</h2>
                {material.sourceLabel && <p className="text-xs text-ink-muted">{material.sourceLabel}</p>}
                {material.licenceNote && <p className="mt-1 text-xs text-ink-faint">{material.licenceNote}</p>}
              </CardBody>
            </Card>
          )}

          <ReportBox materialId={material.id} />

          {canEdit && (
            <Button
              variant="ghost"
              className="w-full text-danger hover:bg-danger-soft"
              loading={remove.isPending}
              onClick={() => {
                if (window.confirm('Remove this material? It will no longer appear in listings. Its review history is kept.')) remove.mutate();
              }}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Remove this material
            </Button>
          )}
        </aside>
      </div>

      {related.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 text-lg font-semibold tracking-tight text-ink">Also in this unit</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {related.map((item) => <MaterialCard key={item.id} material={item} />)}
          </div>
        </section>
      )}
    </Page>
  );
}

/**
 * Inline preview.
 *
 * The file is fetched with the Authorization header and shown from a blob URL,
 * because the route enforces visibility and will not serve a plain <iframe src>
 * for a protected file. Word and PowerPoint cannot render in a browser, so
 * those fall back to a download rather than an empty frame.
 */
function FilePreview({ material, onNotice }: { material: Material; onNotice: (message: string) => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');

  useEffect(() => {
    if (!material.file || material.file.kind !== 'pdf') return undefined;
    let revoked = false;
    let objectUrl: string | null = null;

    setState('loading');
    fetchFileUrl(material.id, 'preview')
      .then((next) => {
        if (revoked) { URL.revokeObjectURL(next); return; }
        objectUrl = next;
        setUrl(next);
        setState('idle');
      })
      .catch((err) => {
        setState('error');
        if (err instanceof ApiError && err.status === 410) onNotice('The stored file is missing from the server. An administrator has been able to see this in the audit log.');
      });

    return () => {
      revoked = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [material.id, material.file, onNotice]);

  if (!material.file) return null;

  if (material.file.kind !== 'pdf') {
    return (
      <Card>
        <CardBody className="pt-5">
          <EmptyState
            icon={<FileWarning className="h-8 w-8" />}
            title={`${material.file.kind.toUpperCase()} files cannot be previewed in the browser`}
            description="Download the file to open it in Word or PowerPoint."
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
      <div className="flex items-center justify-between border-b border-line px-4 py-2">
        <p className="truncate text-xs text-ink-muted">{material.file.originalName}</p>
        <Button size="sm" variant="ghost" onClick={() => void downloadMaterial(material.id, material.file!.originalName)}>
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Download
        </Button>
      </div>

      {state === 'loading' && (
        <div className="flex h-96 items-center justify-center gap-2 text-sm text-ink-muted" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading preview…
        </div>
      )}

      {state === 'error' && (
        <div className="p-5">
          <Alert tone="warn" title="The preview could not be loaded">
            Try downloading the file instead. If this keeps happening, report the material so an administrator can look at it.
          </Alert>
        </div>
      )}

      {url && state === 'idle' && (
        <iframe
          src={url}
          title={`Preview of ${material.title}`}
          className="pdf-frame h-[32rem] w-full border-0 sm:h-[44rem]"
        />
      )}
    </Card>
  );
}

function ReviewsSection({ materialId, isOwner, myReview }: { materialId: string; isOwner: boolean; myReview: { rating: number; comment: string } | null }) {
  const queryClient = useQueryClient();
  const [rating, setRating] = useState(myReview?.rating || 0);
  const [comment, setComment] = useState(myReview?.comment || '');
  const [message, setMessage] = useState('');

  const { data } = useQuery({
    queryKey: ['reviews', materialId],
    queryFn: () => api.get<{ reviews: { id: string; rating: number; comment: string; userName: string; createdAt: string }[] }>(`/materials/${materialId}/reviews`),
  });

  const submit = useMutation({
    mutationFn: () => api.post(`/materials/${materialId}/reviews`, { rating, comment }),
    onSuccess: () => {
      setMessage('Thanks, your review was saved.');
      void queryClient.invalidateQueries({ queryKey: ['reviews', materialId] });
      void queryClient.invalidateQueries({ queryKey: ['material', materialId] });
    },
    onError: (error) => setMessage(error instanceof ApiError ? error.message : 'Could not save your review.'),
  });

  return (
    <Card>
      <CardBody className="pt-5">
        <h2 className="mb-3 text-sm font-semibold text-ink">Reviews</h2>

        {isOwner ? (
          <p className="mb-4 text-sm text-ink-muted">You cannot review your own upload.</p>
        ) : (
          <div className="mb-5 space-y-3 rounded-md border-1.5 border-line bg-surface-sunken p-3">
            <div>
              <span className="mb-1.5 block text-sm font-medium text-ink">Your rating</span>
              <div className="flex gap-1" role="radiogroup" aria-label="Rating out of five">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={rating === value}
                    aria-label={`${value} star${value > 1 ? 's' : ''}`}
                    onClick={() => setRating(value)}
                    className="rounded p-1 text-ink-faint transition-colors hover:text-warn"
                  >
                    <Star className={value <= rating ? 'h-5 w-5 fill-warn text-warn' : 'h-5 w-5'} aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
            <Field label="Comment" htmlFor="review-comment" hint="Optional.">
              <Textarea id="review-comment" rows={2} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} />
            </Field>
            {message && <p className="text-xs text-ink-muted">{message}</p>}
            <Button size="sm" disabled={!rating} loading={submit.isPending} onClick={() => submit.mutate()}>
              {myReview ? 'Update review' : 'Submit review'}
            </Button>
          </div>
        )}

        {data?.reviews.length === 0 && <p className="text-sm text-ink-muted">No reviews yet.</p>}

        <ul className="space-y-3">
          {data?.reviews.map((review) => (
            <li key={review.id} className="border-b border-line pb-3 last:border-0 last:pb-0">
              <div className="flex items-center gap-2">
                <span className="flex" aria-label={`${review.rating} out of 5`}>
                  {[1, 2, 3, 4, 5].map((value) => (
                    <Star key={value} className={value <= review.rating ? 'h-3.5 w-3.5 fill-warn text-warn' : 'h-3.5 w-3.5 text-ink-faint'} aria-hidden="true" />
                  ))}
                </span>
                <span className="text-xs font-medium text-ink">{review.userName || 'A student'}</span>
                <span className="text-2xs text-ink-faint">{formatRelative(review.createdAt)}</span>
              </div>
              {review.comment && <p className="mt-1 text-sm text-ink-muted">{review.comment}</p>}
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}

function ReportBox({ materialId }: { materialId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('wrong_content');
  const [details, setDetails] = useState('');
  const [message, setMessage] = useState('');

  const submit = useMutation({
    mutationFn: () => api.post(`/materials/${materialId}/report`, { reason, details }),
    onSuccess: () => { setMessage('Report submitted. Thank you.'); setOpen(false); },
    onError: (error) => setMessage(error instanceof ApiError ? error.message : 'Could not submit the report.'),
  });

  if (message && !open) return <p className="text-xs text-ink-muted">{message}</p>;

  return open ? (
    <Card>
      <CardBody className="space-y-3 pt-5">
        <h2 className="text-sm font-semibold text-ink">Report this material</h2>
        <Field label="Reason" htmlFor="report-reason">
          <Select id="report-reason" value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="wrong_content">Filed under the wrong subject or unit</option>
            <option value="low_quality">Unreadable or very poor quality</option>
            <option value="duplicate">Duplicate of something else</option>
            <option value="copyright">Copyright concern</option>
            <option value="inappropriate">Inappropriate content</option>
            <option value="spam">Spam</option>
            <option value="other">Something else</option>
          </Select>
        </Field>
        <Field label="Details" htmlFor="report-details" hint="Optional, but it helps.">
          <Textarea id="report-details" rows={2} value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} />
        </Field>
        <div className="flex gap-2">
          <Button size="sm" variant="danger" loading={submit.isPending} onClick={() => submit.mutate()}>Submit report</Button>
          <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
        </div>
      </CardBody>
    </Card>
  ) : (
    <Button variant="ghost" size="sm" className="w-full" onClick={() => setOpen(true)}>
      <Flag className="h-4 w-4" aria-hidden="true" />
      Report a problem
    </Button>
  );
}
