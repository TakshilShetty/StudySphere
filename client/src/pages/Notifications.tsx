import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Check, ShieldCheck, AlertTriangle, XCircle, Star, Inbox } from 'lucide-react';
import { api } from '@/lib/api';
import type { Notification, Pagination } from '@/lib/types';
import { Page, PageHeader, Button, EmptyState, Skeleton, Badge } from '@/components/ui';
import { ErrorState } from '@/pages/Status';
import { cn, formatRelative } from '@/lib/utils';

const ICONS: Record<string, typeof Bell> = {
  material_verified: ShieldCheck,
  material_rejected: XCircle,
  changes_requested: AlertTriangle,
  material_resubmitted: Bell,
  badge_invalidated: AlertTriangle,
  review_received: Star,
  report_resolved: Check,
  senior_queue: Inbox,
  account_notice: Bell,
};

export function NotificationsPage() {
  const queryClient = useQueryClient();
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api.get<{ notifications: Notification[]; unread: number; pagination: Pagination }>('/notifications'),
  });

  const markRead = useMutation({
    mutationFn: (id?: string) => api.post('/notifications/read', id ? { id } : {}),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  if (error) return <Page><ErrorState error={error} onRetry={refetch} context="Your notifications" /></Page>;

  return (
    <Page className="max-w-2xl">
      <PageHeader
        title="Notifications"
        description={data?.unread ? `${data.unread} unread` : 'You are up to date.'}
        action={
          !!data?.unread && (
            <Button variant="secondary" size="sm" loading={markRead.isPending} onClick={() => markRead.mutate(undefined)}>
              <Check className="h-4 w-4" aria-hidden="true" />
              Mark all read
            </Button>
          )
        }
      />

      {isPending && <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}</div>}

      {data && data.notifications.length === 0 && (
        <EmptyState icon={<Bell className="h-8 w-8" />} title="No notifications yet" description="You will hear from us when a Senior Verifier reviews one of your uploads." />
      )}

      {data && data.notifications.length > 0 && (
        <ul className="overflow-hidden rounded-lg border-1.5 border-line-strong shadow-card">
          {data.notifications.map((notification, index) => {
            const Icon = ICONS[notification.type] || Bell;
            const unread = !notification.readAt;
            const body = (
              <>
                <span className={cn('mt-0.5 shrink-0', notification.type === 'material_verified' ? 'text-verified' : 'text-ink-faint')} aria-hidden="true">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className={cn('text-sm', unread ? 'font-semibold text-ink' : 'font-medium text-ink-muted')}>{notification.title}</span>
                    {unread && <Badge tone="accent">New</Badge>}
                  </span>
                  {notification.body && <span className="mt-0.5 block text-xs text-ink-muted">{notification.body}</span>}
                  <span className="mt-0.5 block text-2xs text-ink-faint">{formatRelative(notification.createdAt)}</span>
                </span>
              </>
            );

            return (
              <li key={notification.id} className={cn('bg-surface', index > 0 && 'border-t border-line', unread && 'bg-accent-soft/30')}>
                {notification.link ? (
                  <Link
                    to={notification.link}
                    onClick={() => unread && markRead.mutate(notification.id)}
                    className="flex gap-3 px-4 py-3 transition-colors hover:bg-surface-sunken"
                  >
                    {body}
                  </Link>
                ) : (
                  <div className="flex gap-3 px-4 py-3">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Page>
  );
}
