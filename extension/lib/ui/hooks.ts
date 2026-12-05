import { useEffect, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import { appStateSchema, getState, friendlyError, type AppState } from '../messaging';

export const dateTime = (at: number) => new Date(at).toLocaleString('vi-VN');
export function countdown(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds % 3600 / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
}
export function money(value: string, currency = '') { return [value, currency].filter(Boolean).join(' '); }
export function useRuntime() {
  const [state, setState] = useState<AppState | null>(null);
  const [connectionError, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const offset = useRef(0);
  useEffect(() => {
    let alive = true, pending = false;
    function accept(value: AppState) { if (alive) { offset.current = value.engine.serverNow - Date.now(); setState(value); setError(''); } }
    async function refresh() {
      if (pending) return;
      pending = true;
      try { accept(await getState()); } catch (error) { if (alive) setError(friendlyError(error)); }
      finally { pending = false; }
    }
    const listener: Parameters<typeof browser.runtime.onMessage.addListener>[0] = (message, sender) => {
      if (sender.id !== browser.runtime.id || sender.tab || (sender.url != null && sender.url !== new URL('background.js', browser.runtime.getURL('/offscreen.html')).href)) return;
      if (message?.type !== 'STATE_PUSH') return;
      const parsed = appStateSchema.safeParse(message.state);
      if (parsed.success) accept(parsed.data);
    };
    browser.runtime.onMessage.addListener(listener);
    void refresh();
    const timer = setInterval(() => { void refresh(); }, 5000);
    const clock = setInterval(() => setNow(Date.now() + offset.current), 500);
    return () => { alive = false; clearInterval(timer); clearInterval(clock); browser.runtime.onMessage.removeListener(listener); };
  }, []);
  return { state, now, ready: Boolean(state && !connectionError), connectionError };
}
