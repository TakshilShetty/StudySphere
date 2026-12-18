import { useState, useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  LayoutGrid, Upload, Bookmark, FileUp, Bell, Settings, LogOut, Menu, X,
  Sun, Moon, Monitor, ShieldCheck, Wrench, WifiOff, GraduationCap,
} from 'lucide-react';
import { useSession, useTheme, applyTheme } from '@/lib/store';
import { api } from '@/lib/api';
import { SearchBox } from '@/components/SearchBox';
import { Button, Badge } from '@/components/ui';
import { cn } from '@/lib/utils';
import { useLiveUpdates } from '@/hooks/useLiveUpdates';

/**
 * Primary navigation (brief §5).
 *
 * Deliberately short. Dashboard and Study Materials lead to the same place, so
 * they are a single entry rather than two.
 */
const NAV = [
  { to: '/dashboard', label: 'Study Materials', Icon: LayoutGrid },
  { to: '/upload', label: 'Upload', Icon: Upload },
  { to: '/saved', label: 'Saved', Icon: Bookmark },
  { to: '/my-uploads', label: 'My Uploads', Icon: FileUp },
];

export function AppLayout() {
  const { user, signOut } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);

  useLiveUpdates();

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);

  // Close the mobile menu whenever the route changes.
  useEffect(() => setMenuOpen(false), [location.pathname]);

  const { data: notifications } = useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: () => api.get<{ unread: number }>('/notifications?limit=1'),
    enabled: !!user,
    staleTime: 20_000,
  });

  async function handleSignOut() {
    await signOut();
    navigate('/', { replace: true });
  }

  return (
    <div className="flex min-h-full flex-col">
      {offline && (
        <div className="flex items-center justify-center gap-2 bg-warn-soft px-4 py-2 text-xs text-warn" role="status">
          <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
          You are offline. Pages already loaded still work; uploads will fail until the connection returns.
        </div>
      )}

      <header className="sticky top-0 z-40 border-b-2 border-line-strong bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:px-6 lg:px-8">
          <Link to={user ? '/dashboard' : '/'} className="flex shrink-0 items-center gap-2 text-lg font-bold tracking-tight text-ink">
            <GraduationCap className="h-5 w-5 text-accent" aria-hidden="true" />
            <span className="hidden sm:inline">StudySphere</span>
          </Link>

          <div className="hidden flex-1 md:block">
            <SearchBox className="max-w-md" />
          </div>

          <nav className="ml-auto hidden items-center gap-0.5 lg:flex" aria-label="Main">
            {NAV.map(({ to, label, Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) => cn(
                  'inline-flex items-center gap-1.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors',
                  isActive ? 'bg-accent-soft text-accent' : 'text-ink-muted hover:bg-surface-sunken hover:text-ink'
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-1 lg:ml-0">
            {user?.role === 'senior' && (
              <Link to="/senior" className="hidden items-center gap-1.5 rounded-md px-2.5 py-2 text-sm font-medium text-verified hover:bg-verified-soft sm:inline-flex">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Senior
              </Link>
            )}
            {user?.role === 'admin' && (
              <Link to="/admin" className="hidden items-center gap-1.5 rounded-md px-2.5 py-2 text-sm font-medium text-ink-muted hover:bg-surface-sunken hover:text-ink sm:inline-flex">
                <Wrench className="h-4 w-4" aria-hidden="true" />
                Admin
              </Link>
            )}

            <Link
              to="/notifications"
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-md text-ink-muted hover:bg-surface-sunken hover:text-ink"
              aria-label={notifications?.unread ? `Notifications, ${notifications.unread} unread` : 'Notifications'}
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {!!notifications?.unread && (
                <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-2xs font-semibold text-accent-contrast">
                  {notifications.unread > 9 ? '9+' : notifications.unread}
                </span>
              )}
            </Link>

            <ThemeToggle />

            <Link
              to="/profile"
              className="hidden h-10 items-center gap-2 rounded-md px-2 text-sm text-ink-muted hover:bg-surface-sunken hover:text-ink sm:inline-flex"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent-soft text-2xs font-semibold uppercase text-accent">
                {user?.name?.[0] || '?'}
              </span>
              <span className="hidden max-w-24 truncate lg:inline">{user?.name?.split(' ')[0]}</span>
            </Link>

            <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMenuOpen((v) => !v)} aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen}>
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </Button>
          </div>
        </div>

        <div className="border-t-2 border-line-strong px-4 py-2 md:hidden">
          <SearchBox />
        </div>

        {menuOpen && (
          <nav className="border-t-2 border-line-strong bg-surface px-2 py-2 lg:hidden animate-slide-up" aria-label="Mobile">
            {NAV.map(({ to, label, Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) => cn(
                  'flex items-center gap-3 rounded-md px-3 py-3 text-sm font-medium',
                  isActive ? 'bg-accent-soft text-accent' : 'text-ink-muted hover:bg-surface-sunken'
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </NavLink>
            ))}
            <div className="my-1 border-t border-line" />
            {user?.role === 'senior' && <MobileLink to="/senior" label="Senior portal" Icon={ShieldCheck} />}
            {user?.role === 'admin' && <MobileLink to="/admin" label="Admin" Icon={Wrench} />}
            <MobileLink to="/profile" label="Profile" Icon={Settings} />
            <MobileLink to="/settings" label="Settings" Icon={Settings} />
            <button
              type="button"
              onClick={handleSignOut}
              className="flex w-full items-center gap-3 rounded-md px-3 py-3 text-left text-sm font-medium text-ink-muted hover:bg-surface-sunken"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sign out
            </button>
          </nav>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t-2 border-line-strong bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-ink-faint sm:px-6 lg:px-8">
          <p>StudySphere · academic materials by subject and unit</p>
          <p className="flex items-center gap-1.5">
            <Badge tone="verified" className="gap-1"><ShieldCheck className="h-3 w-3" />Senior Verified</Badge>
            means a Senior Verifier reviewed this revision.
          </p>
        </div>
      </footer>
    </div>
  );
}

function MobileLink({ to, label, Icon }: { to: string; label: string; Icon: typeof Settings }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) => cn(
        'flex items-center gap-3 rounded-md px-3 py-3 text-sm font-medium',
        isActive ? 'bg-accent-soft text-accent' : 'text-ink-muted hover:bg-surface-sunken'
      )}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
      {label}
    </NavLink>
  );
}

function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const next = theme === 'light' ? 'dark' : theme === 'dark' ? 'system' : 'light';
  const Icon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;

  useEffect(() => { applyTheme(theme); }, [theme]);

  return (
    <Button variant="ghost" size="icon" onClick={() => setTheme(next)} aria-label={`Theme: ${theme}. Switch to ${next}.`} title={`Theme: ${theme}`}>
      <Icon className="h-4 w-4" />
    </Button>
  );
}
