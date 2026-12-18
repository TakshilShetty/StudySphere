import { Link } from 'react-router-dom';
import { FileText, Presentation, FileType2, Download, Star, Link2 } from 'lucide-react';
import type { Material } from '@/lib/types';
import { Badge, VerifiedMark, StatusChip } from '@/components/ui';
import { cn, formatBytes, formatRelative } from '@/lib/utils';

const KIND_ICON = { pdf: FileText, docx: FileType2, pptx: Presentation } as const;

/**
 * One material in a list.
 *
 * The badge comes from `material.isVerified` only. A pending item shows its
 * status instead, so it can never be mistaken for an approved one.
 */
export function MaterialCard({ material, showStatus = false, className }: { material: Material; showStatus?: boolean; className?: string }) {
  const Icon = material.file ? KIND_ICON[material.file.kind] : Link2;

  return (
    <Link
      to={`/materials/${material.id}`}
      className={cn(
        'group lift flex gap-3 rounded-lg border-1.5 border-line-strong bg-surface p-4 shadow-card',
        className
      )}
    >
      <span
        className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded border-1.5 border-line-strong/45 bg-surface-sunken text-ink-faint transition-colors group-hover:border-accent group-hover:bg-accent-soft group-hover:text-accent"
        aria-hidden="true"
      >
        <Icon className="h-4 w-4" />
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <h3 className="min-w-0 break-words text-sm font-medium leading-snug text-ink group-hover:text-accent">
            {material.title}
          </h3>
          {material.isVerified && <VerifiedMark />}
          {showStatus && !material.isVerified && <StatusChip status={material.verificationStatus} />}
        </div>

        {material.description && (
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-muted">{material.description}</p>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-ink-faint">
          <Badge tone="neutral">{material.categoryLabel}</Badge>
          <span className="truncate">
            {material.academic.subjectName} · Unit {material.academic.unitNumber}
          </span>
          {material.stats.reviewCount > 0 && (
            <span className="inline-flex items-center gap-1">
              <Star className="h-3 w-3 fill-current" aria-hidden="true" />
              {material.stats.avgRating.toFixed(1)}
              <span className="sr-only">average rating from</span>
              <span aria-hidden="true">({material.stats.reviewCount})</span>
            </span>
          )}
          {material.stats.downloadCount > 0 && (
            <span className="inline-flex items-center gap-1">
              <Download className="h-3 w-3" aria-hidden="true" />
              {material.stats.downloadCount}
            </span>
          )}
          {material.file ? <span>{formatBytes(material.file.size)}</span> : <span>External link</span>}
          <span>{formatRelative(material.createdAt)}</span>
        </div>
      </div>
    </Link>
  );
}

/** Loading placeholder matching the card's shape, so the page does not jump. */
export function MaterialCardSkeleton() {
  return (
    <div className="flex gap-3 rounded-lg border-1.5 border-line-strong bg-surface p-4 shadow-card">
      <div className="skeleton mt-0.5 h-8 w-8 shrink-0" />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="skeleton h-4 w-2/3" />
        <div className="skeleton h-3 w-full" />
        <div className="skeleton h-3 w-1/3" />
      </div>
    </div>
  );
}
