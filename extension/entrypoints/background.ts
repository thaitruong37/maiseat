import { browser } from 'wxt/browser';
import { uiMessageSchema, internalSchema, friendlyError, UI_TARGET, ENGINE_TARGET, BG_TARGET, type EngineCommand, type ResponseEnvelope, type BootState, type AppState } from '@/lib/messaging';
import { snapshotSchema, emptySnapshot, blankProfile, type EngineSnapshot } from '@/lib/domain/types';
import { readSid, writeSid, clearSid, captureSid, readCaptured } from '@/lib/auth/token-store';
import { orderLink } from '@/lib/domain/event';
import { readDraft, saveDraft, clearRecipient, readSettings, saveSettings } from '@/lib/settings';

const JOURNAL = 'ms:journal';
const HOST = 'offscreen.html';
const origins = new Set(['https://www.maiseat.com', 'https://maiseat.com']);
type Sender = Parameters<Parameters<typeof browser.runtime.onMessage.addListener>[0]>[1];

export default defineBackground(() => {
  let creating: Promise<void> | null = null;
  let preparedCsrf: string | null = null;
  let latest: AppState = { engine: emptySnapshot(), profile: blankProfile(), engineAlive: false };
  let captureQueue: Promise<unknown> = Promise.resolve();
  const isOffscreen = (sender: Sender) => sender.id === browser.runtime.id && !sender.tab && sender.url === browser.runtime.getURL('/offscreen.html');
  const trustedUi = (sender: Sender): boolean => {
    if (sender.id !== browser.runtime.id || !sender.url) return false;
    if (!sender.tab) return sender.url === new URL('popup.html', browser.runtime.getURL('/offscreen.html')).href;
    try { return sender.frameId === 0 && origins.has(new URL(sender.url).origin) && origins.has(new URL(sender.tab.url || '').origin); }
    catch { return false; }
  };
  async function hasOffscreen() {
    const contexts = await browser.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'], documentUrls: [browser.runtime.getURL('/offscreen.html')] });
    return contexts.length > 0;
  }
  async function ensureOffscreen() {
    if (await hasOffscreen()) return;
    creating ??= browser.offscreen.createDocument({ url: HOST, reasons: ['BLOBS'], justification: 'Chạy tiến trình giữ vé cùng các thao tác WebCrypto/Blob độc lập với popup và tab.' }).catch(async error => {
      if (!await hasOffscreen()) throw error;
    }).finally(() => { creating = null; });
    await creating;
  }
  async function waitForHost() {
    await ensureOffscreen();
    for (let i = 0; i < 30; i++) {
      try {
        const reply = await browser.runtime.sendMessage({ target: ENGINE_TARGET, type: 'PING' }) as ResponseEnvelope;
        if (reply?.ok) return;
      } catch { /* Only PING is retried, never a booking command. */ }
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw new Error('Engine chưa sẵn sàng. Mở lại extension; không gửi lại nếu đang tạo đơn.');
  }
  async function command(message: EngineCommand) {
    await waitForHost();
    const reply = await browser.runtime.sendMessage({ target: ENGINE_TARGET, command: message }) as ResponseEnvelope | undefined;
    if (!reply) throw new Error('Mất phản hồi engine. Kiểm tra giỏ/đơn nếu đã bấm mua; không gửi lại.');
    if (!reply.ok) throw new Error(reply.error);
    return reply.data;
  }
  async function prepareHeaders(csrf: string) {
    if (preparedCsrf === csrf) return;
    await browser.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [3001],
      addRules: [{
        id: 3001, priority: 1,
        action: { type: 'modifyHeaders', requestHeaders: [
          { header: 'origin', operation: 'set', value: 'https://www.maiseat.com' },
          { header: 'referer', operation: 'set', value: 'https://www.maiseat.com/' },
          ...(csrf ? [{ header: 'cookie', operation: 'set' as const, value: `XSRF-TOKEN=${csrf}` }] : [{ header: 'cookie', operation: 'remove' as const }]),
        ] },
        condition: { regexFilter: '^https://rest\\.maiseat\\.com/api/', initiatorDomains: [browser.runtime.id], resourceTypes: ['xmlhttprequest'] },
      }],
    });
    preparedCsrf = csrf;
  }
  async function readBoot(): Promise<BootState> {
    const got = await browser.storage.local.get(JOURNAL);
    const journal = got[JOURNAL] == null ? null : snapshotSchema.parse(got[JOURNAL]);
    return { journal, sid: await readSid() };
  }
  async function broadcast(snapshot: EngineSnapshot, profile = latest.profile) {
    latest = { engine: snapshot, profile, engineAlive: true };
    const badge = snapshot.stage === 'success' ? 'OK' : snapshot.locked && !snapshot.busy ? '!' : snapshot.busy ? '…' : '';
    void browser.action.setBadgeText({ text: badge });
    void browser.action.setBadgeBackgroundColor({ color: snapshot.stage === 'success' ? '#15803d' : snapshot.locked ? '#b45309' : '#334155' });
    void browser.runtime.sendMessage({ type: 'STATE_PUSH', state: latest }).catch(() => undefined);
    const tabs = await browser.tabs.query({ url: ['https://www.maiseat.com/*', 'https://maiseat.com/*'] });
    for (const tab of tabs) if (tab.id != null) void browser.tabs.sendMessage(tab.id, { type: 'STATE_PUSH', state: latest }, { frameId: 0 }).catch(() => undefined);
  }
  async function internal(raw: unknown) {
    const message = internalSchema.parse(raw);
    switch (message.type) {
      case 'READ_BOOT': return readBoot();
      case 'PREPARE_HEADERS': await prepareHeaders(message.csrf); return null;
      case 'SAVE_SID': if (message.sid) await writeSid(message.sid); else await clearSid(); return null;
      case 'SAVE_JOURNAL': {
        const snap = message.snapshot;
        // Never accept a caller-provided URL for checkout. No credentials/profile are persisted.
        snap.checkoutUrl = snap.orderId ? orderLink(snap.orderId) : null;
        await browser.storage.local.set({ [JOURNAL]: { ...snap, traces: [] } });
        return null;
      }
      case 'ENGINE_UPDATE': await broadcast(message.snapshot, message.profile); return null;
    }
  }
  async function findPageTab(sender: Sender) {
    if (sender.tab?.id != null) return sender.tab.id;
    const active = await browser.tabs.query({ active: true, lastFocusedWindow: true, url: ['https://www.maiseat.com/*', 'https://maiseat.com/*'] });
    if (active[0]?.id != null) return active[0].id;
    const tabs = await browser.tabs.query({ url: ['https://www.maiseat.com/*', 'https://maiseat.com/*'] });
    if (tabs.length === 1 && tabs[0]?.id != null) return tabs[0].id;
    throw new Error('Chuyển sang tab Maiseat đang đăng nhập rồi bấm Tải phiên.');
  }
  async function handleUi(raw: unknown, sender: Sender) {
    const message = uiMessageSchema.parse(raw);
    if (message.type === 'READ_DRAFT') return readDraft();
    if (message.type === 'SAVE_DRAFT') { await saveDraft(message.draft); return null; }
    if (message.type === 'READ_SETTINGS') return readSettings();
    if (message.type === 'SAVE_SETTINGS') { await saveSettings(message.settings); return null; }
    if (message.type === 'OPEN_TAB') {
      const url = new URL(message.url);
      if (!origins.has(url.origin) || url.username || url.password || url.port) throw new Error('Chỉ mở trang Maiseat chính thức.');
      await browser.tabs.create({ url: url.href }); return null;
    }
    if (message.type === 'RELOAD_SESSION') {
      await captureQueue.catch(() => undefined);
      const sid = await readCaptured(await findPageTab(sender));
      return command({ type: 'SET_SESSION', sid });
    }
    if (message.type === 'DISCONNECT') {
      const result = await command(message);
      await clearSid(); await clearRecipient(); await prepareHeaders(''); return result;
    }
    return command(message);
  }
  browser.runtime.onMessage.addListener((message: unknown, sender, reply) => {
    const value = message as { target?: string } | null;
    let work: Promise<unknown>;
    if (value?.target === BG_TARGET) {
      if (!isOffscreen(sender)) { reply({ ok: false, error: 'Nguồn nội bộ không hợp lệ' }); return false; }
      work = internal(message);
    } else if (value?.target === UI_TARGET) {
      if (!trustedUi(sender)) { reply({ ok: false, error: 'Nguồn giao diện không hợp lệ' }); return false; }
      work = handleUi(message, sender);
    } else return false;
    work.then(data => reply({ ok: true, data })).catch(error => reply({ ok: false, error: friendlyError(error) }));
    return true;
  });
  browser.webRequest.onBeforeSendHeaders.addListener(details => {
    // Passive capture of this site's SID only. No body/risk token/cookie capture.
    if (details.tabId < 0 || !details.initiator || !origins.has(details.initiator)) return undefined;
    const sid = details.requestHeaders?.find(h => h.name.toLowerCase() === 'sid')?.value;
    if (!sid || !/^[a-zA-Z0-9_.-]{16,512}$/.test(sid)) return undefined;
    captureQueue = captureQueue.catch(() => undefined).then(() => captureSid(details.tabId, sid));
    void captureQueue.catch(() => undefined);
    return undefined;
  }, { urls: ['https://rest.maiseat.com/api/*'] }, ['requestHeaders']);
  const boot = () => {
    void browser.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(() => undefined);
    void browser.alarms.create('ms:host', { periodInMinutes: 1 });
  };
  browser.runtime.onInstalled.addListener(boot);
  browser.runtime.onStartup.addListener(boot);
  browser.alarms.onAlarm.addListener(alarm => { if (alarm.name === 'ms:host') void ensureOffscreen().catch(() => undefined); });
});
