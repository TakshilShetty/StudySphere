import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, CornerDownLeft } from 'lucide-react';
import { api } from '@/lib/api';
import type { Subject } from '@/lib/types';
import { cn } from '@/lib/utils';

interface Suggestions {
  subjects: (Subject & { groupName: string })[];
  units: { subjectId: string; subjectName: string; unitId: string; number: number; name: string; materialCount: number }[];
}

/**
 * Search with subject and unit suggestions.
 *
 * Suggestions come from the API, which only returns catalogued subjects, so a
 * student is never offered a page that cannot exist.
 */
export function SearchBox({ className, autoFocus }: { className?: string; autoFocus?: boolean }) {
  const navigate = useNavigate();
  const [value, setValue] = useState('');
  const [open, setOpen] = useState(false);
  const [debounced, setDebounced] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value.trim()), 220);
    return () => clearTimeout(timer);
  }, [value]);

  // Close the suggestion list when focus or the pointer leaves it.
  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const { data } = useQuery({
    queryKey: ['suggest', debounced],
    queryFn: () => api.get<Suggestions>(`/search/suggest?q=${encodeURIComponent(debounced)}`),
    enabled: debounced.length >= 2,
    staleTime: 30_000,
  });

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!value.trim()) return;
    setOpen(false);
    navigate(`/search?q=${encodeURIComponent(value.trim())}`);
  }

  const hasSuggestions = !!data && (data.subjects.length > 0 || data.units.length > 0);

  return (
    <div ref={containerRef} className={cn('relative', className)}>
      <form onSubmit={submit} role="search">
        <label htmlFor="site-search" className="sr-only">Search materials</label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" aria-hidden="true" />
          <input
            id="site-search"
            type="search"
            value={value}
            autoFocus={autoFocus}
            onChange={(e) => { setValue(e.target.value); setOpen(true); }}
            onFocus={() => setOpen(true)}
            placeholder="Try “DSA Unit 4” or “OS short notes”"
            autoComplete="off"
            className="h-10 w-full rounded-md border border-line-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint"
            aria-expanded={open && hasSuggestions}
            aria-controls="search-suggestions"
          />
        </div>
      </form>

      {open && hasSuggestions && (
        <div
          id="search-suggestions"
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-80 overflow-y-auto rounded-md border-1.5 border-line-strong shadow-card bg-surface p-1 shadow-pop animate-slide-up"
        >
          {data.units.length > 0 && (
            <>
              <p className="px-2 py-1.5 text-2xs font-medium uppercase tracking-wide text-ink-faint">Units</p>
              {data.units.map((unit) => (
                <button
                  key={unit.unitId}
                  type="button"
                  onClick={() => { setOpen(false); navigate(`/subjects/${unit.subjectId}/units/${unit.unitId}`); }}
                  className="flex w-full items-center justify-between gap-3 rounded px-2 py-2 text-left text-sm hover:bg-surface-sunken"
                >
                  <span className="min-w-0 truncate text-ink">
                    {unit.subjectName} <span className="text-ink-muted">· Unit {unit.number}</span>
                  </span>
                  <span className="shrink-0 text-2xs text-ink-faint">{unit.materialCount} items</span>
                </button>
              ))}
            </>
          )}

          {data.subjects.length > 0 && (
            <>
              <p className="px-2 py-1.5 text-2xs font-medium uppercase tracking-wide text-ink-faint">Subjects</p>
              {data.subjects.map((subject) => (
                <button
                  key={subject.id}
                  type="button"
                  onClick={() => { setOpen(false); navigate(`/subjects/${subject.id}`); }}
                  className="flex w-full items-center justify-between gap-3 rounded px-2 py-2 text-left text-sm hover:bg-surface-sunken"
                >
                  <span className="min-w-0 truncate text-ink">{subject.name}</span>
                  <span className="shrink-0 font-mono text-2xs text-ink-faint">{subject.code}</span>
                </button>
              ))}
            </>
          )}

          <button
            type="button"
            onClick={() => { setOpen(false); navigate(`/search?q=${encodeURIComponent(value.trim())}`); }}
            className="mt-1 flex w-full items-center gap-2 rounded border-t border-line px-2 py-2 text-left text-xs text-ink-muted hover:bg-surface-sunken"
          >
            <CornerDownLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Search everything for “{value.trim()}”
          </button>
        </div>
      )}
    </div>
  );
}
