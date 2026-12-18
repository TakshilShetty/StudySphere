import { Link } from 'react-router-dom';
import { FileQuestion, ShieldX, WifiOff, AlertTriangle, RefreshCw } from 'lucide-react';
import { Page, Button, ButtonLink, EmptyState, Alert } from '@/components/ui';
import { ApiError } from '@/lib/api';

/** 404 — a page that does not exist, with a way back. */
export function NotFoundPage() {
  return (
    <Page className="flex min-h-[60vh] items-center justify-center">
      <EmptyState
        icon={<FileQuestion className="h-10 w-10" />}
        title="That page does not exist"
        description="The link may be out of date, or the material may have been removed."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <ButtonLink to="/dashboard">Go to Study Materials</ButtonLink>
            <ButtonLink to="/search" variant="secondary">Search instead</ButtonLink>
          </div>
        }
        className="border-none bg-transparent"
      />
    </Page>
  );
}

/** 403 — signed in, but not for this area. */
export function AccessDeniedPage({ requiredRole }: { requiredRole?: string }) {
  return (
    <Page className="flex min-h-[60vh] items-center justify-center">
      <EmptyState
        icon={<ShieldX className="h-10 w-10" />}
        title="You do not have access to this area"
        description={
          requiredRole
            ? `This section is for ${requiredRole} accounts. Senior Verifier accounts are created by an administrator; they cannot be requested here.`
            : 'Your account does not have permission for this page.'
        }
        action={<ButtonLink to="/dashboard">Back to Study Materials</ButtonLink>}
        className="border-none bg-transparent"
      />
    </Page>
  );
}

/**
 * The single error presenter used by every data-loading page, so a failure
 * always arrives with an explanation and a recovery action rather than a blank
 * screen (brief §4).
 */
export function ErrorState({ error, onRetry, context }: { error: unknown; onRetry?: () => void; context?: string }) {
  const apiError = error instanceof ApiError ? error : null;

  if (apiError?.isOffline) {
    return (
      <Alert
        tone="warn"
        title="You appear to be offline"
        action={onRetry && <Button size="sm" variant="secondary" onClick={onRetry}><RefreshCw className="h-3.5 w-3.5" />Try again</Button>}
      >
        <span className="flex items-center gap-2"><WifiOff className="h-4 w-4" aria-hidden="true" />StudySphere could not be reached. Check your connection, then try again.</span>
      </Alert>
    );
  }

  if (apiError?.status === 404) {
    return (
      <Alert tone="neutral" title={context ? `${context} could not be found` : 'Not found'}>
        It may have been removed, or the link may be out of date. <Link to="/dashboard" className="font-medium text-accent underline">Go back to Study Materials</Link>.
      </Alert>
    );
  }

  if (apiError?.status === 403) {
    return <Alert tone="warn" title="You do not have permission to see this">{apiError.message}</Alert>;
  }

  if (apiError?.status === 401) {
    return (
      <Alert tone="warn" title="Your session has ended" action={<ButtonLink to="/login" size="sm">Sign in again</ButtonLink>}>
        Please sign in again to continue.
      </Alert>
    );
  }

  return (
    <Alert
      tone="danger"
      title="Something went wrong"
      action={onRetry && <Button size="sm" variant="secondary" onClick={onRetry}><RefreshCw className="h-3.5 w-3.5" />Try again</Button>}
    >
      <span className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        {apiError?.message || 'An unexpected error occurred. Please try again.'}
      </span>
    </Alert>
  );
}
