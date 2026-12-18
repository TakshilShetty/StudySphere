import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getToken } from '@/lib/api';
import { useSession } from '@/lib/store';

/**
 * Keeps an open page in step with decisions made in another session.
 *
 * The browser's own EventSource cannot send an Authorization header, so the
 * stream is read with fetch and parsed by hand. When a verification decision
 * arrives, the affected queries are invalidated, which is what makes an
 * already-open student dashboard show a new badge and an updated count without
 * a reload (brief §11).
 */
export function useLiveUpdates() {
  const queryClient = useQueryClient();
  const user = useSession((s) => s.user);

  useEffect(() => {
    if (!user) return undefined;
    const token = getToken();
    if (!token) return undefined;

    const controller = new AbortController();
    let cancelled = false;
    let retryDelay = 2000;

    async function listen() {
      try {
        const response = await fetch('/api/events', {
          headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
          signal: controller.signal,
        });
        if (!response.ok || !response.body) throw new Error(`stream failed: ${response.status}`);

        retryDelay = 2000; // a good connection resets the backoff
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          // Events are separated by a blank line.
          const chunks = buffer.split('\n\n');
          buffer = chunks.pop() || '';
          for (const chunk of chunks) {
            const line = chunk.split('\n').find((l) => l.startsWith('data:'));
            if (!line) continue; // a heartbeat comment
            try {
              handle(JSON.parse(line.slice(5).trim()));
            } catch {
              /* ignore a malformed frame rather than dropping the stream */
            }
          }
        }
      } catch {
        /* falls through to the retry below */
      }

      if (!cancelled) {
        // Reconnect with a capped backoff; a dropped stream must not spin.
        setTimeout(listen, retryDelay);
        retryDelay = Math.min(retryDelay * 2, 30_000);
      }
    }

    function handle(event: { kind: string; materialId?: string; subjectId?: string }) {
      if (event.kind === 'verification_changed') {
        // Counts, listings and the material itself may all have changed.
        queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        queryClient.invalidateQueries({ queryKey: ['materials'] });
        queryClient.invalidateQueries({ queryKey: ['my-uploads'] });
        queryClient.invalidateQueries({ queryKey: ['senior-queue'] });
        queryClient.invalidateQueries({ queryKey: ['search'] });
        if (event.subjectId) queryClient.invalidateQueries({ queryKey: ['subject', event.subjectId] });
        if (event.materialId) queryClient.invalidateQueries({ queryKey: ['material', event.materialId] });
        queryClient.invalidateQueries({ queryKey: ['unit'] });
      }
      if (event.kind === 'notification') {
        queryClient.invalidateQueries({ queryKey: ['notifications'] });
      }
    }

    void listen();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [user, queryClient]);
}

/** Reports whether the browser currently has a network connection. */
export function useOnlineStatus() {
  useEffect(() => {
    const update = () => {
      document.documentElement.dataset.offline = navigator.onLine ? 'false' : 'true';
    };
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
}
