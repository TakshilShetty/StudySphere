import { NavLink, Outlet, Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, Wrench, LogOut, ArrowLeft } from 'lucide-react';
import { useSession } from '@/lib/store';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import { useLiveUpdates } from '@/hooks/useLiveUpdates';

/**
 * Shared chrome for the senior and admin portals.
 *
 * The senior portal is kept visually distinct from the student app, so a
 * reviewer always knows which hat they are wearing.
 */
export function StaffLayout({ kind }: { kind: 'senior' | 'admin' }) {
  const { user, signOut } = useSession();
  const navigate = useNavigate();
  useLiveUpdates();

  const links = kind === 'senior'
    ? [
        { to: '/senior', label: 'Overview', end: true },
        { to: '/senior/queue', label: 'Review queue' },
        { to: '/senior/history', label: 'My decisions' },
      ]
    : [
        { to: '/admin', label: 'Overview', end: true },
        { to: '/admin/users', label: 'Users' },
        { to: '/admin/catalogue', label: 'Catalogue' },
        { to: '/admin/moderation', label: 'Moderation' },
        { to: '/admin/reports', label: 'Reports' },
      ];

  const Icon = kind === 'senior' ? ShieldCheck : Wrench;

  return (
    <div className="flex min-h-full flex-col bg-surface-sunken">
      <header className={cn('border-b', kind === 'senior' ? 'border-verified/20 bg-verified-soft' : 'border-line bg-surface')}>
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:px-6 lg:px-8">
          <span className={cn('flex items-center gap-2 font-semibold tracking-tight', kind === 'senior' ? 'text-verified' : 'text-ink')}>
            <Icon className="h-5 w-5" aria-hidden="true" />
            {kind === 'senior' ? 'Senior Verifier' : 'Administration'}
          </span>

          <nav className="ml-4 hidden items-center gap-0.5 sm:flex" aria-label={kind}>
            {links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.end}
                className={({ isActive }) => cn(
                  'rounded-md px-2.5 py-2 text-sm font-medium transition-colors',
                  isActive ? 'bg-surface text-ink shadow-card' : 'text-ink-muted hover:text-ink'
                )}
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-1">
            <Link to="/dashboard" className="hidden items-center gap-1.5 rounded-md px-2.5 py-2 text-sm text-ink-muted hover:text-ink sm:inline-flex">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Student view
            </Link>
            <span className="hidden text-sm text-ink-muted md:inline">{user?.name}</span>
            <Button variant="ghost" size="icon" onClick={async () => { await signOut(); navigate('/', { replace: true }); }} aria-label="Sign out">
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <nav className="flex gap-1 overflow-x-auto border-t-2 border-line-strong/50 px-2 py-1.5 sm:hidden" aria-label={`${kind} mobile`}>
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) => cn(
                'shrink-0 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium',
                isActive ? 'bg-surface text-ink' : 'text-ink-muted'
              )}
            >
              {link.label}
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="flex-1">
        <Outlet />
      </main>
    </div>
  );
}
