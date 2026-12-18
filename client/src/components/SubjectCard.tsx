import { Link } from 'react-router-dom';
import { ShieldCheck, FlaskConical } from 'lucide-react';
import type { Subject } from '@/lib/types';
import { Badge } from '@/components/ui';
import { cn, pluralize } from '@/lib/utils';

/**
 * A subject tile.
 *
 * The unit row is the point of this card: one numbered square per unit,
 * mustard where that unit holds material and teal where a senior has verified
 * something in it. A student can see at a glance which units are still empty
 * before an exam, which is the question this whole site exists to answer.
 *
 * The verified count is per subject and derived from genuine decisions, so a
 * single approved note never reads as certifying the whole subject. A subject
 * with any verified material is outlined and shadowed in teal, which is the
 * only place in the card that colour is allowed to appear.
 */
export function SubjectCard({ subject, className }: { subject: Subject; className?: string }) {
  const units = subject.units || [];
  const isLab = units.length === 0;
  const covered = units.filter((u) => u.materialCount > 0).length;
  const hasVerified = subject.verifiedCount > 0;

  return (
    <Link
      to={`/subjects/${subject.id}`}
      className={cn(
        'group lift flex flex-col gap-3.5 rounded-lg border-1.5 bg-surface p-4',
        hasVerified ? 'border-verified shadow-verified' : 'border-line-strong shadow-card',
        className
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <span className="stamp block truncate">{subject.code || 'no course code'}</span>
          <h3 className="mt-0.5 break-words text-lg font-bold leading-tight tracking-tight text-ink group-hover:text-accent">
            {subject.name}
          </h3>
        </div>

        <div className="shrink-0 text-right">
          <div className="tabular text-3xl font-bold leading-none text-ink">{subject.materialCount}</div>
          <div className="stamp mt-1">{subject.materialCount === 1 ? 'material' : 'materials'}</div>
        </div>
      </div>

      {/* ── Units ── */}
      {isLab ? (
        <p className="flex items-center gap-1.5 text-xs text-ink-muted">
          <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
          Laboratory course — no units
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <div
            className="flex flex-wrap gap-1"
            role="img"
            aria-label={`${covered} of ${units.length} units have material`}
          >
            {units.map((unit) => (
              <span
                key={unit.id}
                title={`Unit ${unit.number}: ${unit.materialCount === 0 ? 'empty' : pluralize(unit.materialCount, 'material')}`}
                className={cn(
                  'grid h-6 w-6 place-items-center rounded border-1.5 font-mono text-2xs font-semibold transition-colors',
                  unit.verifiedCount > 0
                    ? 'border-verified bg-verified text-verified-contrast'
                    : unit.materialCount > 0
                      ? 'border-line-strong bg-partial text-partial-contrast'
                      : 'border-line-strong/45 text-ink-faint'
                )}
              >
                {unit.number}
              </span>
            ))}
          </div>

          {hasVerified && (
            <Badge tone="verified">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              {subject.verifiedCount} verified
            </Badge>
          )}
          {subject.electiveGroup !== 'core' && (
            <Badge tone="accent">{subject.electiveGroup}</Badge>
          )}
        </div>
      )}

      {!isLab && (
        <p className="stamp normal-case tracking-normal">
          {covered === 0
            ? `${units.length} units · nothing uploaded yet`
            : `${covered} of ${units.length} units covered`}
        </p>
      )}
    </Link>
  );
}

export function SubjectCardSkeleton() {
  return (
    <div className="flex flex-col gap-3.5 rounded-lg border-1.5 border-line-strong bg-surface p-4 shadow-card">
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 space-y-2">
          <div className="skeleton h-2.5 w-16" />
          <div className="skeleton h-5 w-3/4" />
        </div>
        <div className="skeleton h-8 w-10 shrink-0" />
      </div>
      <div className="flex gap-1">
        {[0, 1, 2, 3, 4].map((i) => <div key={i} className="skeleton h-6 w-6" />)}
      </div>
      <div className="skeleton h-3 w-2/3" />
    </div>
  );
}
