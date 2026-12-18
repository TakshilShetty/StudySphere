import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { User } from './types';
import { api, setToken, getToken } from './api';

/* ── Session ──────────────────────────────────────────────────────────────
 * The user object is never trusted for authorisation: the server re-reads the
 * role from the database on every request. It exists here only so the UI can
 * show the right navigation without an extra round trip.
 * ───────────────────────────────────────────────────────────────────────── */
interface SessionState {
  user: User | null;
  status: 'idle' | 'loading' | 'ready';
  setUser: (user: User | null) => void;
  refresh: () => Promise<void>;
  signIn: (email: string, password: string, portal?: 'senior') => Promise<User>;
  register: (input: { name: string; email: string; password: string; usn?: string }) => Promise<User>;
  signOut: () => Promise<void>;
}

export const useSession = create<SessionState>((set, get) => ({
  user: null,
  status: 'idle',

  setUser: (user) => set({ user, status: 'ready' }),

  refresh: async () => {
    if (!getToken()) {
      set({ user: null, status: 'ready' });
      return;
    }
    set({ status: 'loading' });
    try {
      const data = await api.get<{ user: User }>('/auth/me');
      set({ user: data.user, status: 'ready' });
    } catch {
      setToken(null);
      set({ user: null, status: 'ready' });
    }
  },

  signIn: async (email, password, portal) => {
    const data = await api.post<{ user: User; token: string }>('/auth/login', { email, password, portal });
    setToken(data.token);
    set({ user: data.user, status: 'ready' });
    return data.user;
  },

  register: async (input) => {
    const data = await api.post<{ user: User; token: string }>('/auth/register', input);
    setToken(data.token);
    set({ user: data.user, status: 'ready' });
    return data.user;
  },

  signOut: async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      /* the token is cleared locally regardless */
    }
    setToken(null);
    set({ user: null, status: 'ready' });
    void get;
  },
}));

/* ── Theme ────────────────────────────────────────────────────────────────── */
type Theme = 'light' | 'dark' | 'system';

interface ThemeState {
  theme: Theme;
  setTheme: (theme: Theme) => void;
}

export const useTheme = create<ThemeState>()(
  persist(
    (set) => ({
      theme: 'system',
      setTheme: (theme) => {
        set({ theme });
        applyTheme(theme);
      },
    }),
    { name: 'studysphere.theme' }
  )
);

export function applyTheme(theme: Theme) {
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const dark = theme === 'dark' || (theme === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', dark);
}

/* ── Browsing selection ───────────────────────────────────────────────────
 * The academic path the student is currently browsing. Kept separate from
 * their SAVED preference, so exploring another branch never overwrites the
 * default they set during setup (brief §5).
 * ───────────────────────────────────────────────────────────────────────── */
interface BrowseState {
  schemeId: string | null;
  yearOfStudy: number | null;
  groupId: string | null;
  semester: number | null;
  set: (patch: Partial<Omit<BrowseState, 'set' | 'reset' | 'resetBelow'>>) => void;
  reset: () => void;
  /** Clears every selection below the given level, so a stale choice cannot persist. */
  resetBelow: (level: 'scheme' | 'year' | 'group') => void;
}

export const useBrowse = create<BrowseState>((set) => ({
  schemeId: null,
  yearOfStudy: null,
  groupId: null,
  semester: null,
  set: (patch) => set(patch),
  reset: () => set({ schemeId: null, yearOfStudy: null, groupId: null, semester: null }),
  resetBelow: (level) => {
    if (level === 'scheme') set({ yearOfStudy: null, groupId: null, semester: null });
    if (level === 'year') set({ groupId: null, semester: null });
    if (level === 'group') set({ semester: null });
  },
}));
