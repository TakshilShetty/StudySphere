import { forwardRef, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { ShieldCheck, Clock, AlertTriangle, XCircle, RotateCcw } from 'lucide-react';

/* ════════════════════════════ Button ════════════════════════════ */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'verified';
type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

const BUTTON_BASE =
  'inline-flex items-center justify-center gap-2 rounded-md font-semibold ' +
  'transition-[background-color,color,box-shadow,transform] duration-100 ' +
  'disabled:pointer-events-none disabled:opacity-50 select-none whitespace-nowrap';

/*
 * A raised button is drawn with a hard outline and an offset shadow, and on
 * press it moves into that shadow rather than scaling. Ghost is deliberately
 * flat: it carries neither, so a toolbar of icon buttons does not read as a
 * row of stacked paper.
 *
 * `danger` is an outline rather than a solid fill. Filled, it would sit a few
 * degrees of hue away from the coral primary and the two would be mistaken
 * for one another at a glance; outlined, a destructive action is unmistakable
 * and is also fractionally less inviting to click, which is the right bias.
 */
const RAISED =
  'border-1.5 border-line-strong shadow-card ' +
  'active:translate-x-[3px] active:translate-y-[3px] active:shadow-none';

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: `${RAISED} bg-accent text-accent-contrast hover:bg-accent/90`,
  secondary: `${RAISED} bg-surface text-ink hover:bg-surface-sunken`,
  ghost: 'text-ink-muted hover:bg-surface-sunken hover:text-ink',
  danger: `${RAISED} bg-danger-soft text-danger border-danger hover:bg-danger/15`,
  verified: `${RAISED} bg-verified text-verified-contrast hover:bg-verified/90`,
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  // Minimum 36px tall and 44px wide targets so controls stay usable on touch.
  sm: 'h-9 px-3 text-sm',
  md: 'h-10 px-4 text-sm',
  lg: 'h-11 px-5 text-base',
  icon: 'h-10 w-10',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', loading, children, disabled, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(BUTTON_BASE, BUTTON_VARIANTS[variant], BUTTON_SIZES[size], className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && <Spinner className="h-4 w-4" />}
      {children}
    </button>
  )
);
Button.displayName = 'Button';

/** A link styled as a button, for navigation that should not look like a form control. */
export function ButtonLink({
  to, className, variant = 'primary', size = 'md', children, ...props
}: { to: string; variant?: ButtonVariant; size?: ButtonSize; className?: string; children: ReactNode } & Omit<HTMLAttributes<HTMLAnchorElement>, 'children'>) {
  return (
    <Link to={to} className={cn(BUTTON_BASE, BUTTON_VARIANTS[variant], BUTTON_SIZES[size], className)} {...props}>
      {children}
    </Link>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={cn('animate-spin', className)} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className="opacity-20" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
      <path className="opacity-90" d="M12 2a10 10 0 0 1 10 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/* ════════════════════════════ Surfaces ════════════════════════════ */

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-lg border-1.5 border-line-strong bg-surface shadow-card', className)} {...props} />;
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-5 pt-5 pb-3', className)} {...props} />;
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn('text-lg font-bold tracking-tight text-ink', className)} {...props} />;
}

export function CardDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('mt-1 text-sm text-ink-muted', className)} {...props} />;
}

export function CardBody({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-5 pb-5', className)} {...props} />;
}

/** A labelled section heading used across pages. */
export function SectionHeading({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-xl font-bold tracking-tight text-ink">{title}</h2>
        {description && <p className="mt-1 text-sm text-ink-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}

/* ════════════════════════════ Form controls ════════════════════════════ */

interface FieldProps {
  label: string;
  htmlFor?: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}

export function Field({ label, htmlFor, error, hint, required, children, className }: FieldProps) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={htmlFor} className="block text-sm font-medium text-ink">
        {label}
        {required && <span className="ml-1 text-danger" aria-hidden="true">*</span>}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-ink-muted">{hint}</p>}
      {error && (
        <p className="flex items-start gap-1.5 text-xs text-danger" role="alert">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

const CONTROL =
  'w-full rounded-md border-1.5 bg-surface px-3 text-sm text-ink placeholder:text-ink-faint ' +
  'transition-colors disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:text-ink-faint';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  ({ className, invalid, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(CONTROL, 'h-10', invalid ? 'border-danger' : 'border-line-strong', className)}
      aria-invalid={invalid || undefined}
      {...props}
    />
  )
);
Input.displayName = 'Input';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(
  ({ className, invalid, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(CONTROL, 'min-h-24 py-2 leading-relaxed', invalid ? 'border-danger' : 'border-line-strong', className)}
      aria-invalid={invalid || undefined}
      {...props}
    />
  )
);
Textarea.displayName = 'Textarea';

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }>(
  ({ className, invalid, children, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(CONTROL, 'h-10 pr-8', invalid ? 'border-danger' : 'border-line-strong', className)}
      aria-invalid={invalid || undefined}
      {...props}
    >
      {children}
    </select>
  )
);
Select.displayName = 'Select';

/* ════════════════════════════ Badges ════════════════════════════ */

export function Badge({
  className, tone = 'neutral', children, ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: 'neutral' | 'accent' | 'verified' | 'warn' | 'danger' }) {
  const tones = {
    neutral: 'bg-surface-sunken text-ink-muted border-line-strong/40',
    accent: 'bg-accent-soft text-accent border-accent/60',
    verified: 'bg-verified-soft text-verified border-verified/60',
    warn: 'bg-warn-soft text-warn border-warn/60',
    danger: 'bg-danger-soft text-danger border-danger/60',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-2xs ' +
        'font-medium uppercase tracking-[0.07em]',
        tones[tone], className
      )}
      {...props}
    >
      {children}
    </span>
  );
}

/**
 * The Senior Verified mark.
 *
 * Rendered ONLY from `material.isVerified`, which the server computes from a
 * stored decision on the current revision. There is no prop that can force it
 * on, and teal is used nowhere else in the interface — so a teal mark anywhere
 * on the site always means a Senior Verifier approved that exact revision.
 */
export function VerifiedMark({ size = 'sm', className }: { size?: 'sm' | 'md'; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded border-1.5 border-verified bg-verified-soft font-mono ' +
        'font-semibold uppercase tracking-[0.07em] text-verified',
        size === 'sm' ? 'px-1.5 py-0.5 text-2xs' : 'px-2 py-1 text-xs',
        className
      )}
      title="Reviewed and verified by a Senior Verifier"
    >
      <ShieldCheck className={size === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5'} aria-hidden="true" />
      Senior Verified
    </span>
  );
}

/** The status chip shown on a material the viewer owns or reviews. */
export function StatusChip({ status, className }: { status: string; className?: string }) {
  const map: Record<string, { tone: 'neutral' | 'accent' | 'verified' | 'warn' | 'danger'; label: string; Icon: typeof Clock }> = {
    pending: { tone: 'neutral', label: 'Pending review', Icon: Clock },
    resubmitted: { tone: 'accent', label: 'Resubmitted', Icon: RotateCcw },
    verified: { tone: 'verified', label: 'Senior Verified', Icon: ShieldCheck },
    changes_requested: { tone: 'warn', label: 'Changes requested', Icon: AlertTriangle },
    rejected: { tone: 'danger', label: 'Rejected', Icon: XCircle },
  };
  const entry = map[status] || map.pending;
  const { Icon } = entry;
  return (
    <Badge tone={entry.tone} className={className}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {entry.label}
    </Badge>
  );
}

/* ════════════════════════════ Feedback ════════════════════════════ */

export function Alert({
  tone = 'neutral', title, children, className, action,
}: { tone?: 'neutral' | 'accent' | 'verified' | 'warn' | 'danger'; title?: string; children?: ReactNode; className?: string; action?: ReactNode }) {
  const tones = {
    neutral: 'border-line-strong/40 border-l-ink bg-surface-sunken text-ink',
    accent: 'border-accent/40 border-l-accent bg-accent-soft text-ink',
    verified: 'border-verified/40 border-l-verified bg-verified-soft text-ink',
    warn: 'border-warn/40 border-l-warn bg-warn-soft text-ink',
    danger: 'border-danger/40 border-l-danger bg-danger-soft text-ink',
  };
  return (
    <div className={cn('rounded-md border border-l-4 px-4 py-3 text-sm', tones[tone], className)} role={tone === 'danger' ? 'alert' : undefined}>
      {title && <p className="font-medium">{title}</p>}
      {children && <div className={cn('text-ink-muted', title && 'mt-1')}>{children}</div>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/** Skeleton placeholder. Width and height come from the caller's classes. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton', className)} aria-hidden="true" />;
}

/** A consistent empty state with a recovery action. */
export function EmptyState({
  icon, title, description, action, className,
}: { icon?: ReactNode; title: string; description?: string; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center rounded-lg border-1.5 border-dashed border-line-strong bg-surface px-6 py-12 text-center', className)}>
      {icon && <div className="mb-3 text-ink-faint">{icon}</div>}
      <p className="text-base font-medium text-ink">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-ink-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/* ════════════════════════════ Layout helpers ════════════════════════════ */

export function Page({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('mx-auto w-full max-w-6xl px-4 py-6 animate-fade-in sm:px-6 lg:px-8', className)} {...props} />;
}

export function PageHeader({ title, description, breadcrumb, action }: { title: string; description?: string; breadcrumb?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-6">
      {breadcrumb && <div className="mb-2">{breadcrumb}</div>}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">{title}</h1>
          {description && <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">{description}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    </header>
  );
}

/** Key-value row used on detail pages. */
export function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2">
      <dt className="stamp w-36 shrink-0">{label}</dt>
      <dd className="min-w-0 flex-1 text-sm text-ink">{children}</dd>
    </div>
  );
}

/** Tabs rendered as links, so each view is a real URL. */
export function TabBar({ tabs, className }: { tabs: { to: string; label: string; count?: number; active: boolean }[]; className?: string }) {
  return (
    <nav className={cn('-mb-px flex gap-1 overflow-x-auto border-b border-line', className)} aria-label="Views">
      {tabs.map((tab) => (
        <Link
          key={tab.to}
          to={tab.to}
          aria-current={tab.active ? 'page' : undefined}
          className={cn(
            'flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors',
            tab.active ? 'border-accent text-accent' : 'border-transparent text-ink-muted hover:border-line-strong hover:text-ink'
          )}
        >
          {tab.label}
          {tab.count !== undefined && (
            <span className={cn('rounded px-1.5 py-0.5 text-2xs', tab.active ? 'bg-accent-soft text-accent' : 'bg-surface-sunken text-ink-muted')}>
              {tab.count}
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}
