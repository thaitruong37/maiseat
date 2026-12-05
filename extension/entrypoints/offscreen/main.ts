import { browser } from 'wxt/browser';
import { MaiseatApi } from '@/lib/api/client';
import { Engine } from '@/lib/runtime/engine';
import { InspectionCache } from '@/lib/runtime/inspection-cache';
import { projectId, parseProject, parsePerforms, parsePrices } from '@/lib/domain/event';
import { engineCommandSchema, friendlyError, BG_TARGET, ENGINE_TARGET, type InternalMessage, type BootState, type ResponseEnvelope, type EngineCommand, type AppState } from '@/lib/messaging';

// Only runtime messaging is used here: offscreen does NOT have storage/tabs/cookies.
async function internal<T>(message: InternalMessage): Promise<T> {
  const response = await browser.runtime.sendMessage({ target: BG_TARGET, ...message }) as ResponseEnvelope<T> | undefined;
  if (!response?.ok) throw new Error(response && !response.ok ? response.error : 'Không có xác nhận từ background.');
  return response.data;
}
const boot = internal<BootState>({ type: 'READ_BOOT' });
const api = new MaiseatApi({
  prepareHeaders: csrf => internal<void>({ type: 'PREPARE_HEADERS', csrf }),
  onSession: sid => internal<void>({ type: 'SAVE_SID', sid }),
});
const engine = new Engine(api, {
  async load() { const data = await boot; if (data.sid) api.setSession(data.sid); return data.journal; },
  async save(snapshot) { await internal({ type: 'SAVE_JOURNAL', snapshot }); },
});
const push = () => { void internal({ type: 'ENGINE_UPDATE', snapshot: engine.snapshot(), profile: api.profile }).catch(() => undefined); };
engine.onUpdate = push;
api.onTrace = entry => engine.trace(entry);
const ready = engine.ready.then(push);
// Attach a handler now so a corrupt journal fails closed without an unhandled rejection.
void ready.catch(() => undefined);
let editing: Promise<unknown> = Promise.resolve();
const inspections = new InspectionCache();

async function dispatch(command: EngineCommand): Promise<unknown> {
  await ready;
  switch (command.type) {
    case 'GET_STATE': return { engine: engine.snapshot(), profile: api.profile, engineAlive: true } satisfies AppState;
    case 'GET_LOGS': { const snapshot = engine.snapshot(); return { stage: snapshot.stage, message: snapshot.message, runId: snapshot.runId, logs: snapshot.logs, traces: snapshot.traces }; }
    case 'READ_EVENT': return inspections.read(command.projectId);
    case 'STOP_HUNT': return engine.stop();
    default: {
      const task = editing.catch(() => undefined).then(async () => {
        switch (command.type) {
          case 'START_HUNT': return engine.start(command.config);
          case 'CHECK': return engine.check(command.config);
          case 'SUBMIT': return engine.submit(command.runId);
          case 'RECONCILE': return engine.reconcile(command.orderId);
          case 'ACKNOWLEDGE': return engine.acknowledge(command.confirmed);
        }
        engine.assertEditable();
        switch (command.type) {
          case 'SET_SESSION': {
            api.setSession(command.sid);
            await internal({ type: 'SAVE_SID', sid: command.sid });
            try { const profile = await api.readProfile(); push(); return profile; }
            catch (error) { api.clear(); await internal({ type: 'SAVE_SID', sid: '' }); push(); throw error; }
          }
          case 'DISCONNECT': api.clear(); await internal({ type: 'SAVE_SID', sid: '' }); push(); return api.profile;
          case 'INSPECT_EVENT': {
            const id = projectId(command.input);
            inspections.invalidate(id);
            await api.syncClock();
            const project = parseProject(await api.call('maiseat/project/detail', 'GET', { projectId: id }));
            if (project.id !== id) throw new Error('Phản hồi sự kiện không khớp.');
            const performs = parsePerforms(await api.call('maiseat/v1/perform/list', 'GET', { projectId: id }));
            const inspection = { project, performs, serverNow: api.now() };
            inspections.remember(inspection);
            return inspection;
          }
          case 'GET_PRICES': return parsePrices(await api.call('maiseat/price/list', 'GET', { projectId: command.projectId, performId: command.performId }), command.performId);
          case 'GET_ADDRESSES': return api.addresses();
          default: throw new Error('Lệnh không hỗ trợ trong engine.');
        }
      });
      editing = task; return task;
    }
  }
}

browser.runtime.onMessage.addListener((raw: unknown, sender, reply) => {
  const message = raw as { target?: string; type?: string; command?: unknown } | null;
  if (message?.target !== ENGINE_TARGET) return false;
  // Reject popup/content directly calling the engine; background is the only dispatcher.
  const backgroundUrl = new URL('background.js', location.href).href;
  if (sender.id !== browser.runtime.id || sender.tab || (sender.url != null && sender.url !== backgroundUrl)) { reply({ ok: false, error: 'Nguồn lệnh không hợp lệ' }); return false; }
  let work: Promise<unknown>;
  if (message.type === 'PING') work = ready.then(() => null);
  else {
    const parsed = engineCommandSchema.safeParse(message.command);
    if (!parsed.success) { reply({ ok: false, error: 'Lệnh không hợp lệ' }); return false; }
    work = dispatch(parsed.data);
  }
  work.then(data => reply({ ok: true, data })).catch(error => reply({ ok: false, error: friendlyError(error) }));
  return true;
});
