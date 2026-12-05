import { useEffect, useRef, useState } from 'react';
import { command, friendlyError, type InspectResult } from '../messaging';
import { useRuntime } from './hooks';
import { draftSchema, emptyDraft, type Draft, type UiSettings } from '../settings';
import { huntConfigSchema, recipientSchema, type Price, type Address, type Profile } from '../domain/types';
import { projectId } from '../domain/event';
import { sameAccount } from '../domain/profile';
import { selectionIssue } from './ticket-selection';
import { eventContext, selectionAfterInspection, visibleSetupBlocker } from './event-context';

export function useDesk(initialInput = '') {
  const runtime = useRuntime();
  const { state, connectionError } = runtime;
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(true);
  const [error, setError] = useState('');
  const [working, setWorking] = useState('');
  const [persisted, setPersisted] = useState('');
  const [inspection, setInspection] = useState<InspectResult | null>(null);
  const project = inspection?.project ?? null, performs = inspection?.performs ?? [];
  const [catalog, setCatalog] = useState<Record<string, Price[]>>({});
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [autoSubmit, setAutoSubmit] = useState(false);
  const operation = useRef(false), alive = useRef(true), catalogEpoch = useRef(0);
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    let active = true;
    void Promise.all([command<Draft>({ type: 'READ_DRAFT' }), command<UiSettings>({ type: 'READ_SETTINGS' }).catch(() => ({ panelOpen: true }))]).then(async ([saved, settings]) => {
      if (!active) return;
      let parsed = draftSchema.parse(saved);
      const encoded = JSON.stringify(parsed);
      if (!parsed.eventInput && initialInput) parsed.eventInput = initialInput;
      let restored: InspectResult | null = null;
      try {
        const cached = await command<InspectResult | null>({ type: 'READ_EVENT', projectId: projectId(parsed.eventInput) });
        if (cached) { parsed = selectionAfterInspection(parsed, cached); restored = cached; }
      } catch { /* Optional memory cache only. Never mark a saved link as loaded or fetch the API here. */ }
      if (!active) return;
      setPersisted(encoded); setInspection(restored);
      setDraft(parsed); setOpen(settings.panelOpen); setLoaded(true);
    }).catch(e => { if (active) setError(friendlyError(e)); });
    return () => { active = false; };
  }, [initialInput]);
  // Preserve write order; a delayed autosave can never overtake the Start/Form save.
  async function persist(value: Draft) {
    const encoded = JSON.stringify(value);
    const task = saveQueue.current.catch(() => undefined).then(() => command({ type: 'SAVE_DRAFT', draft: value }));
    saveQueue.current = task;
    await task;
    if (alive.current) setPersisted(encoded);
  }
  useEffect(() => {
    if (!loaded || persisted === JSON.stringify(draft)) return;
    const timer = setTimeout(() => { void persist(draft).catch(e => { if (alive.current) setError(friendlyError(e)); }); }, 400);
    return () => clearTimeout(timer);
  }, [draft, loaded, persisted]);
  function patch(update: Partial<Draft>) { setDraft(current => ({ ...current, ...update })); }
  async function act(label: string, work: () => Promise<unknown>) {
    if (operation.current) return;
    operation.current = true; setWorking(label); setError('');
    try { await work(); } catch (e) { if (alive.current) setError(friendlyError(e)); }
    finally { operation.current = false; if (alive.current) setWorking(''); }
  }
  async function scan() {
    const id = projectId(draft.eventInput);
    catalogEpoch.current++;
    setInspection(null); setCatalog({});
    const data = await command<InspectResult>({ type: 'INSPECT_EVENT', input: id });
    if (!alive.current) return;
    const next = selectionAfterInspection(draft, data);
    setInspection(data); setDraft(next);
    await persist(next);
  }
  async function loadPrices(id: string): Promise<Price[]> {
    if (!project || !contextMatches) throw new Error('Tải sự kiện trước khi chọn vé.');
    const epoch = catalogEpoch.current;
    const values = await command<Price[]>({ type: 'GET_PRICES', projectId: project.id, performId: id });
    if (epoch !== catalogEpoch.current) throw new Error('Sự kiện đã đổi. Mở lại danh sách hạng vé.');
    if (alive.current) setCatalog(current => ({ ...current, [id]: values }));
    return values;
  }
  async function loadAddresses() {
    const values = await command<Address[]>({ type: 'GET_ADDRESSES' });
    setAddresses(values);
    setDraft(current => ({ ...current, addressId: values.some(a => a.id === current.addressId) ? current.addressId : values.find(a => a.isDefault)?.id ?? values[0]?.id ?? '' }));
  }
  async function reloadSession() {
    const before = state?.profile;
    const profile = await command<Profile>({ type: 'RELOAD_SESSION' });
    if (!sameAccount(before, profile)) {
      patch({ recipient: { email: '', phone: '', nationPrefix: '84' }, addressId: '' });
      setAddresses([]); setAutoSubmit(false);
    }
    await loadAddresses();
  }
  async function disconnect() {
    await command({ type: 'DISCONNECT' });
    patch({ recipient: { email: '', phone: '', nationPrefix: '84' }, addressId: '' }); setAddresses([]); setAutoSubmit(false);
  }
  function toggleOpen() {
    const panelOpen = !open; setOpen(panelOpen);
    void command({ type: 'SAVE_SETTINGS', settings: { panelOpen } }).catch(e => setError(friendlyError(e)));
  }
  const context = eventContext(draft, inspection), contextMatches = context === 'ready';
  const loadingEvent = working === 'Tải sự kiện';
  const blocked = !loaded || !state || Boolean(working || state.engine.busy || state.engine.locked || connectionError);
  const limit = Math.min(100, ...draft.targets.map(t => performs.find(p => p.id === t.performId)?.orderLimit ?? 100));
  const receiverValid = recipientSchema.safeParse(draft.recipient).success && /^[1-9]\d{0,14}$/.test(draft.addressId);
  const ticketsIssue = project ? selectionIssue(performs, catalog, draft.targets, draft.quantity) : null;
  let blocker = '';
  if (!project || !contextMatches) blocker = 'Tải sự kiện trước khi bắt đầu.';
  else if (!state?.profile.connected) blocker = 'Đăng nhập Maiseat rồi tải phiên.';
  else if (!draft.targets.length) blocker = 'Chưa chọn hạng vé.';
  else if (ticketsIssue) blocker = ticketsIssue;
  else if (!receiverValid) blocker = 'Thiếu thông tin nhận vé.';
  const canRun = !blocked && !blocker;
  const setupWarning = visibleSetupBlocker(context, blocker, Boolean(working), Boolean(error || connectionError));
  function config() { return huntConfigSchema.parse({ projectId: project?.id, targets: draft.targets, quantity: draft.quantity, recipient: draft.recipient, addressId: draft.addressId, autoSubmit }); }
  async function start(checkOnly: boolean) {
    if (!contextMatches || blocker) throw new Error(blocker || 'Sự kiện đã đổi. Tải lại sự kiện.');
    const value = config(); await persist(draft);
    await command({ type: checkOnly ? 'CHECK' : 'START_HUNT', config: value });
  }
  async function saveForm() {
    recipientSchema.parse(draft.recipient);
    if (!/^[1-9]\d{0,14}$/.test(draft.addressId)) throw new Error('Chọn địa chỉ đã lưu trên Maiseat.');
    await persist(draft);
  }
  return { ...runtime, draft, loaded, open, error, working, project, performs, catalog, addresses, autoSubmit, setAutoSubmit,
    blocked, limit, receiverValid, contextMatches, eventContext: context, loadingEvent, ticketsIssue, blocker, setupWarning, canRun, saved: loaded && persisted === JSON.stringify(draft),
    patch, act, scan, loadPrices, loadAddresses, reloadSession, disconnect, toggleOpen, start, saveForm, clearError: () => setError('') };
}
export type Desk = ReturnType<typeof useDesk>;
