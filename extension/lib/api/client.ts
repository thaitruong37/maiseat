import { signature, encryptField } from '../auth/signature';
import { obj, text, list, identifier } from '../domain/event';
import { blankProfile, type Profile, type Address, type Trace } from '../domain/types';
import { parseUserProfile } from '../domain/profile';

const ROOT = 'https://rest.maiseat.com';
const routes = new Set(['system/time', 'getCsrfToken', 'maiseat/site/config', 'maiseat/project/detail', 'maiseat/user/userInfo', 'maiseat/v1/perform/list', 'maiseat/price/list', 'maiseat/createSession/v2', 'maiseat/confirmOrder', 'maiseat/item/list', 'maiseat/address/list', 'maiseat/refreshOrder', 'maiseat/submitOrder', 'maiseat/payment/method']);
const reasons: Record<string, string> = {
  '1005': 'Phiên đăng nhập đã hết hạn. Kết nối lại tài khoản.', '1013': 'CSRF đã hết hạn. Kết nối lại trước lượt tiếp theo.',
  '100': 'Maiseat từ chối truy cập. Tiếp tục xác minh trên trang chính thức.', '50414': 'Hạng vé không còn đủ số lượng.',
  '50407': 'Vượt giới hạn mua của tài khoản/sự kiện.', '50431': 'Sự kiện yêu cầu thông tin người tham dự. Tiếp tục trên Maiseat.',
  'NETWORK': 'Kết nối tới Maiseat bị gián đoạn.', 'TIMEOUT': 'Maiseat không phản hồi kịp.', 'BLOCKED': 'Maiseat yêu cầu xác minh/chặn truy cập. Đã dừng; mở trang chính thức.',
  'FETCH_CONTEXT': 'Lỗi nội bộ extension khi gọi fetch. Cập nhật hoặc tải lại extension và trang Maiseat.',
  'PROFILE_RESPONSE': 'Không đọc được định danh tài khoản từ Maiseat. Chưa xác minh được phiên đăng nhập.',
  '429': 'Maiseat yêu cầu giảm tốc độ. Đã dừng; chờ hết thời gian trước khi thử lại.',
};
export class ApiError extends Error {
  constructor(readonly code: string, readonly status = 0, readonly retryAt = 0) {
    super(reasons[code] ?? (status >= 500 ? 'Máy chủ Maiseat đang lỗi.' : `Maiseat từ chối yêu cầu (${code}).`));
    this.name = 'ApiError';
  }
}
export type Fetcher = (input: string, init: RequestInit) => Promise<Response>;
export interface TransportHooks {
  prepareHeaders(csrf: string): Promise<void>;
  onSession(sid: string): Promise<void>;
}
export interface ApiPort {
  profile: Profile;
  offset: number;
  now(): number;
  call(path: string, method?: 'GET' | 'POST', data?: Record<string, unknown>, signal?: AbortSignal): Promise<unknown>;
  syncClock(): Promise<number>;
  readProfile(): Promise<Profile>;
  addresses(): Promise<Address[]>;
  hasPriceToken(projectId: string): boolean;
  clear(): void;
}
/** Serial requests, fresh CSRF/signatures and no automatic mutation retries. */
export class MaiseatApi implements ApiPort {
  private sid = '';
  private csrf = '';
  private csrfUntil = 0;
  private priceTokens = new Map<string, string>();
  private tail: Promise<unknown> = Promise.resolve();
  private lastSent = 0;
  private cooldownUntil = 0;
  offset = 0;
  profile: Profile = blankProfile();
  onTrace?: (trace: Trace) => void;
  // Native browser fetch requires its global receiver, not this MaiseatApi instance.
  constructor(private transport: TransportHooks, private fetcher: Fetcher = (input, init) => globalThis.fetch(input, init), private intervalMs = 250) {}
  now() { return Date.now() + this.offset; }
  setSession(sid: string) {
    if (!/^[a-zA-Z0-9_.-]{16,512}$/.test(sid)) throw new Error('Phiên không hợp lệ. Đăng nhập Maiseat rồi tải lại phiên.');
    this.clear(); this.sid = sid;
  }
  clear() { this.sid = ''; this.csrf = ''; this.csrfUntil = 0; this.profile = blankProfile(); this.priceTokens.clear(); }
  hasPriceToken(id: string) { return Boolean(this.priceTokens.get(id)); }
  private async csrfToken(signal?: AbortSignal) {
    if (this.csrf && this.csrfUntil > Date.now()) return;
    const r = await this.send('getCsrfToken', 'GET', {}, signal, false);
    const d = obj(r);
    if (!/^[a-zA-Z0-9_-]{16,256}$/.test(text(d.xsrfToken))) throw new Error('Không lấy được CSRF từ Maiseat');
    this.csrf = text(d.xsrfToken);
    // Public client caches expireTime in minutes; cap to 20 minutes locally.
    const minutes = typeof d.expireTime === 'number' && d.expireTime > 0 ? Math.min(20, d.expireTime) : 10;
    this.csrfUntil = Date.now() + minutes * 60_000;
  }
  async call(path: string, method: 'GET' | 'POST' = 'GET', data: Record<string, unknown> = {}, signal?: AbortSignal): Promise<unknown> {
    if (!routes.has(path) || ['getCsrfToken', 'system/time'].includes(path) && method !== 'GET') throw new Error('API không nằm trong danh sách cho phép');
    const task = this.tail.catch(() => undefined).then(async () => {
      signal?.throwIfAborted();
      if (!['getCsrfToken', 'system/time'].includes(path)) await this.csrfToken(signal);
      try { return await this.send(path, method, data, signal); }
      catch (e) {
        // Only replay a safe GET after a confirmed CSRF rejection. Never replay a POST.
        if (e instanceof ApiError && e.code === '1013' && method === 'GET' && path !== 'getCsrfToken') {
          this.csrf = ''; await this.csrfToken(signal); return this.send(path, method, data, signal);
        }
        throw e;
      }
    });
    this.tail = task;
    return task;
  }
  private async send(path: string, method: 'GET' | 'POST', data: Record<string, unknown>, signal?: AbortSignal, signed = true): Promise<unknown> {
    signal?.throwIfAborted();
    const delay = Math.max(this.cooldownUntil, this.lastSent + this.intervalMs) - Date.now();
    if (delay > 0) await pause(delay, signal);
    // Chrome forbids setting Cookie/Origin/Referer via fetch. Background owns a
    // session-only DNR rule scoped to this extension + rest.maiseat.com/api/.
    await this.transport.prepareHeaders(this.csrf);
    signal?.throwIfAborted();
    const k = String(Date.now()), t = Date.now(), query = method === 'GET' ? data : {};
    const body = structuredClone(data);
    if (path === 'maiseat/submitOrder') {
      const receiver = obj(body.orderReceiveParam);
      if (typeof receiver.receivePhone === 'string') receiver.receivePhone = await encryptField(receiver.receivePhone, k);
    }
    const headers: Record<string, string> = {
      Accept: 'application/json', language: 'en_US', currency: 'VND', channel: 'mt@pc@other', site: 'pc', tenant: '1', k,
    };
    if (this.sid) headers.sid = this.sid;
    if (this.csrf) headers['X-XSRF-TOKEN'] = this.csrf;
    if (this.profile.connected) headers['mix-uid'] = this.profile.accountId;
    if (signed && path !== 'system/time') Object.assign(headers, { t: String(t), sign: signature(method === 'POST' ? body : query, t), epeius: String(t), hecate: signature(query, t), coeus: '10086', _r: String(Math.floor(Math.random() * 100)) });
    if (method === 'POST') headers['Content-Type'] = 'application/json;charset=UTF-8';
    if (path === 'maiseat/createSession/v2') {
      const token = this.priceTokens.get(text(obj(body.cartGood).projectId));
      if (!token) throw new Error('Thiếu X-Token mới của hạng vé. Tải lại hạng vé trước khi chạy.');
      headers['X-Token'] = token;
    }
    const url = new URL(`/api/${path}`, ROOT);
    if (method === 'GET') for (const [key, value] of Object.entries(query)) url.searchParams.set(key, String(value));
    const started = Date.now(); this.lastSent = started;
    let status = 0, code = '';
    try {
      const timeout = AbortSignal.timeout(method === 'POST' ? 60_000 : 20_000);
      const mutation = ['maiseat/createSession/v2', 'maiseat/submitOrder'].includes(path);
      signal?.throwIfAborted();
      const response = await this.fetcher(url.href, { method, headers, body: method === 'POST' ? JSON.stringify(body) : undefined, redirect: 'error', credentials: 'omit', signal: signal && !mutation ? AbortSignal.any([timeout, signal]) : timeout });
      status = response.status;
      if (status === 429) {
        const retry = response.headers.get('retry-after') ?? '';
        const ms = /^\d+(?:\.\d+)?$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - Date.now();
        this.cooldownUntil = Date.now() + (Number.isFinite(ms) ? Math.max(2000, ms) : 30_000);
        throw new ApiError('429', status, this.cooldownUntil);
      }
      if ([401, 403].includes(status)) throw new ApiError(status === 401 ? '1005' : 'BLOCKED', status);
      if (!response.ok) throw new ApiError(`HTTP_${status}`, status);
      const raw = await response.text();
      // Don't follow captcha redirects, emulate challenges or expose response HTML.
      if (raw.length > 8_000_000 || /<(?:html|!doctype)/i.test(raw)) throw new ApiError('BLOCKED', status);
      let envelope: Record<string, unknown>;
      try { envelope = obj(JSON.parse(raw)); } catch { throw new ApiError('INVALID_RESPONSE', status); }
      code = /^\d{1,10}$/.test(text(envelope.code)) ? text(envelope.code) : 'INVALID_RESPONSE';
      if (code !== '200' || envelope.success !== true) throw new ApiError(code, status);
      if (path === 'maiseat/user/userInfo') {
        const profile = parseUserProfile(envelope.data);
        if (!profile) { this.profile = blankProfile(); throw new ApiError('PROFILE_RESPONSE', status); }
        this.profile = profile;
      }
      const sid = response.headers.get('sid');
      if (sid && /^[a-zA-Z0-9_.-]{16,512}$/.test(sid)) {
        this.sid = sid;
        try { await this.transport.onSession(sid); } catch { /* Keep successful order data; journal still owns reconciliation. */ }
      }
      if (path === 'maiseat/price/list') {
        const token = response.headers.get('x-token');
        if (token && token.length <= 4096) this.priceTokens.set(text(data.projectId), token);
        else this.priceTokens.delete(text(data.projectId));
      }
      if (path === 'system/time') {
        const stamp = obj(envelope.data).systemTimestamp;
        if (typeof stamp !== 'number' || !Number.isFinite(stamp)) throw new ApiError('INVALID_RESPONSE', status);
        this.offset = stamp - (started + Date.now()) / 2;
      }
      return envelope.data;
    } catch (error) {
      if (error instanceof ApiError) { code = error.code; if (code === '1005') this.profile = blankProfile(); throw error; }
      if (signal?.aborted) throw signal.reason;
      // Retain a safe diagnostic code, never raw errors that may contain headers/PII.
      if (error instanceof TypeError && /\billegal invocation\b|\bincompatible receiver\b/i.test(error.message)) code = 'FETCH_CONTEXT';
      else code = error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name) ? 'TIMEOUT' : 'NETWORK';
      throw new ApiError(code, status);
    } finally {
      try { this.onTrace?.({ at: started, method, path, status, ms: Date.now() - started, code }); } catch { /* telemetry is non-authoritative */ }
    }
  }
  async syncClock() {
    await this.call('system/time');
    return this.offset;
  }
  async readProfile() {
    await this.call('maiseat/user/userInfo');
    return this.profile;
  }
  async addresses(): Promise<Address[]> {
    const d = obj(await this.call('maiseat/address/list', 'POST', { withEncrypted: true }));
    if (!Array.isArray(d.addressList)) throw new Error('Không đọc được danh sách địa chỉ nhận vé');
    return list(d.addressList).map(v => { const a = obj(v); return { id: identifier(a.addressId), email: text(a.maskEmail), phone: text(a.maskMobile), name: text(a.maskConsigneeName), isDefault: a.isDefault === 1 }; });
  }
}
export function pause(ms: number, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const cleanup = () => signal?.removeEventListener('abort', abort);
    const timer = setTimeout(() => { cleanup(); resolve(); }, ms);
    function abort() { clearTimeout(timer); cleanup(); reject(signal?.reason); }
    signal?.addEventListener('abort', abort, { once: true });
  });
}

