import { huntConfigSchema, emptySnapshot, type EngineSnapshot, type HuntConfig, type Target, type Perform, type Quote, type Stage } from '../domain/types';
import { ApiError, pause, type ApiPort } from '../api/client';
import { obj, text, identifier, parseProject, parsePerforms, parsePrices, parseQuote, orderLink } from '../domain/event';

export interface Journal { load(): Promise<EngineSnapshot | null>; save(snapshot: EngineSnapshot): Promise<void> }
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Có lỗi không xác định. Đã dừng.';

/** Lives only in offscreen. All durable writes are acknowledged by background before POST. */
export class Engine {
  private state = emptySnapshot();
  private controller?: AbortController;
  private config?: HuntConfig;
  private selected?: Target;
  private reserveDispatched = false;
  private submitDispatched = false;
  private storageHealthy = true;
  readonly ready: Promise<void>;
  onUpdate?: (snapshot: EngineSnapshot) => void;
  constructor(readonly api: ApiPort, private journal: Journal) { this.ready = this.restore(); }
  private async restore() {
    const old = await this.journal.load();
    if (!old) return;
    this.state = { ...emptySnapshot(), ...old, busy: false, traces: [] };
    if (old.locked || ['reserving', 'review', 'submitting', 'uncertain'].includes(old.stage)) {
      this.state.stage = old.orderId ? 'success' : 'uncertain';
      this.state.locked = true;
      this.state.message = old.orderId ? 'Đã khôi phục mã đơn. Kiểm tra trên Maiseat.' : 'Lượt trước gián đoạn. Kiểm tra giỏ/đơn trước khi chạy tiếp.';
    } else if (old.busy) { this.state.stage = 'stopped'; this.state.message = 'Lượt trước đã dừng. Không tự chạy lại.'; }
    if (this.state.orderId) this.state.checkoutUrl = orderLink(this.state.orderId);
    else this.state.checkoutUrl = null;
  }
  snapshot(): EngineSnapshot { return structuredClone({ ...this.state, serverNow: this.api.now() }); }
  trace(entry: EngineSnapshot['traces'][number]) { this.state.traces = [...this.state.traces.slice(-99), entry]; }
  private notify() { try { this.onUpdate?.(this.snapshot()); } catch { /* UI is non-authoritative */ } }
  private async save() {
    try { await this.journal.save(this.snapshot()); }
    catch {
      this.storageHealthy = false;
      this.state.locked = true;
      this.state.stage = this.state.orderId ? 'success' : 'uncertain';
      this.state.message = this.state.orderId ? 'Có mã đơn nhưng không lưu được. Chép mã và kiểm tra Maiseat.' : 'Không lưu được nhật ký. Đã khóa mua để tránh mất dấu đơn.';
      this.log(this.state.message, 'error');
    }
    this.notify();
  }
  private requireStorage() { if (!this.storageHealthy) throw new Error('Không lưu được nhật ký. Chưa gửi yêu cầu mua mới.'); }
  private async set(stage: Stage, message: string) { this.state.stage = stage; this.state.message = message; this.log(message); await this.save(); }
  private log(message: string, level: 'info' | 'warn' | 'error' = 'info') { this.state.logs = [...this.state.logs.slice(-149), { at: Date.now(), level, message }]; }
  assertEditable() { if (this.state.busy || this.state.locked) throw new Error('Lượt đang chạy hoặc giỏ/đơn cần đối soát. Dừng và kiểm tra trước.'); }
  private async preflight(config: HuntConfig, signal?: AbortSignal) {
    await this.api.readProfile(); signal?.throwIfAborted();
    await this.api.syncClock(); signal?.throwIfAborted();
    const project = parseProject(await this.api.call('maiseat/project/detail', 'GET', { projectId: config.projectId }, signal));
    this.state.projectId = config.projectId; this.state.eventName = project.title.slice(0, 500); this.state.quantity = config.quantity;
    const performs = parsePerforms(await this.api.call('maiseat/v1/perform/list', 'GET', { projectId: config.projectId }, signal));
    const seen = new Set<string>();
    for (const target of config.targets) {
      const key = `${target.performId}:${target.priceId}`;
      if (seen.has(key)) throw new Error('Ưu tiên có hạng vé trùng');
      seen.add(key); validatePerform(performs, target, config.quantity);
      const prices = parsePrices(await this.api.call('maiseat/price/list', 'GET', { projectId: config.projectId, performId: target.performId }, signal), target.performId);
      if (!prices.some(p => p.id === target.priceId)) throw new Error('Hạng vé không còn thuộc suất đã chọn.');
    }
    const addresses = await this.api.addresses(); signal?.throwIfAborted();
    if (!addresses.some(a => a.id === config.addressId)) throw new Error('Địa chỉ không thuộc tài khoản. Tải lại địa chỉ.');
    if (project.saleStatus !== 4 && !project.saleAt) throw new Error('Chưa công bố giờ bán đáng tin cậy.');
    return project;
  }
  async check(input: unknown) {
    await this.ready; this.assertEditable();
    const config = huntConfigSchema.parse(input);
    this.controller = new AbortController();
    this.state.busy = true;
    await this.set('checking', 'Đang kiểm tra phiên và cấu hình');
    try {
      this.requireStorage();
      const project = await this.preflight(config, this.controller.signal);
      this.state.saleAt = project.saleAt;
      await this.set('idle', 'Kiểm tra đạt. Chưa giữ vé hoặc tạo đơn.');
      return { ok: true };
    } catch (error) { await this.set(this.controller.signal.aborted ? 'stopped' : 'error', errorText(error)); throw error; }
    finally { this.state.busy = false; await this.save(); }
  }
  async start(input: unknown) {
    await this.ready; this.assertEditable();
    const config = huntConfigSchema.parse(input);
    this.config = config; this.selected = undefined; this.reserveDispatched = false; this.submitDispatched = false;
    this.controller = new AbortController();
    this.state = { ...emptySnapshot(), traces: this.state.traces.slice(-20), runId: crypto.randomUUID(), busy: true };
    await this.set('checking', 'Đang kiểm tra trước khi chạy');
    if (!this.storageHealthy) { this.state.busy = false; this.requireStorage(); }
    void this.execute(config, this.controller.signal);
    return this.snapshot();
  }
  private async execute(config: HuntConfig, signal: AbortSignal) {
    try {
      let project = await this.preflight(config, signal);
      this.state.saleAt = project.saleAt;
      if (project.saleAt && project.saleAt > this.api.now()) {
        await this.set('waiting', 'Canh giờ mở bán theo đồng hồ Maiseat');
        let lastRefresh = Date.now();
        while (project.saleAt && this.api.now() < project.saleAt) {
          signal.throwIfAborted();
          await pause(Math.min(500, Math.max(1, project.saleAt - this.api.now())), signal);
          if (Date.now() - lastRefresh >= 30_000 && project.saleAt - this.api.now() > 5000) {
            await this.api.syncClock();
            project = parseProject(await this.api.call('maiseat/project/detail', 'GET', { projectId: config.projectId }, signal));
            this.state.saleAt = project.saleAt; lastRefresh = Date.now(); await this.save(); this.requireStorage();
            if (!project.saleAt && project.saleStatus !== 4) throw new Error('Lịch bán bị gỡ. Đã dừng.');
          }
        }
      }
      signal.throwIfAborted();
      project = parseProject(await this.api.call('maiseat/project/detail', 'GET', { projectId: config.projectId }, signal));
      if (project.saleStatus !== 4 || project.saleAt && project.saleAt > this.api.now()) throw new Error('Maiseat chưa cho mua. Không gửi giữ vé.');
      const performs = parsePerforms(await this.api.call('maiseat/v1/perform/list', 'GET', { projectId: config.projectId }, signal));
      for (const target of config.targets) validatePerform(performs, target, config.quantity);
      for (const target of config.targets) {
        signal.throwIfAborted();
        const prices = parsePrices(await this.api.call('maiseat/price/list', 'GET', { projectId: config.projectId, performId: target.performId }, signal), target.performId);
        const price = prices.find(p => p.id === target.priceId);
        if (!price) throw new Error('Hạng đã thay đổi sau khi canh giờ.');
        if (!price.available) { this.log(`Hạng ${target.priceId} chưa thể mua.`, 'warn'); continue; }
        if (!this.api.hasPriceToken(config.projectId)) throw new Error('Không có X-Token mới cho hạng vé.');
        this.selected = target; this.state.locked = true;
        await this.set('reserving', `Đang giữ ${config.quantity} vé hạng ${target.priceId}`);
        this.requireStorage(); signal.throwIfAborted(); this.reserveDispatched = true;
        try {
          const reserved = await this.api.call('maiseat/createSession/v2', 'POST', { cartGood: { projectId: Number(config.projectId), eventId: Number(target.performId), priceInfoList: [{ priceId: Number(target.priceId), goodCount: config.quantity }] } }, signal);
          if (reserved !== true) throw new Error('Kết quả giữ vé chưa rõ. Kiểm tra Maiseat.');
        } catch (error) {
          if (error instanceof ApiError && error.code === '50414') {
            this.reserveDispatched = false; this.state.locked = false;
            this.log(`Hạng ${target.priceId}: Maiseat xác nhận thiếu vé.`, 'warn'); continue;
          }
          throw error;
        }
        signal.throwIfAborted();
        const confirm = await this.api.call('maiseat/confirmOrder', 'POST', { useCoupon: true, timeZoneId: 'Asia/Bangkok' }, signal);
        const first = parseQuote(confirm, config, target);
        const attendees = obj(await this.api.call('maiseat/item/list', 'POST', { projectId: Number(config.projectId), performId: Number(target.performId), priceIds: [Number(target.priceId)], hasStock: false }, signal));
        if (!Array.isArray(attendees.cards) || attendees.cards.length) throw new Error('Có biểu mẫu người tham dự chưa hỗ trợ. Tiếp tục trên Maiseat.');
        const refreshed = await this.api.call('maiseat/refreshOrder', 'POST', { useCoupon: true, timeZoneId: 'Asia/Bangkok', orderReceiveParam: { expressAddressId: Number(config.addressId), exitTicketCert: 1 } }, signal);
        const quote = parseQuote(refreshed, config, target); this.state.quote = quote;
        if (Math.abs(Number(quote.totalMoney) - Number(quote.ticketMoney) - Number(quote.serviceMoney)) > 0.005) throw new Error('Giỏ có khuyến mại/phí chưa hỗ trợ. Kiểm tra Maiseat.');
        if (quote.expiresAt && quote.expiresAt <= this.api.now()) throw new Error('Giỏ đã hết thời gian giữ.');
        await this.set('review', 'Đã giữ vé. Kiểm tra giá trước khi tạo đơn.');
        this.requireStorage(); signal.throwIfAborted();
        if (config.autoSubmit && sameQuote(first, quote)) { this.state.busy = false; await this.submit(this.state.runId); }
        else if (config.autoSubmit) this.log('Giá đã đổi. Cần xác nhận thủ công.', 'warn');
        return;
      }
      this.state.locked = false; await this.set('stopped', 'Hết ưu tiên; chưa giữ được vé. Không tự quét lại.');
    } catch (error) {
      const uncertain = this.reserveDispatched || this.submitDispatched || !this.storageHealthy;
      this.state.locked = uncertain;
      if (this.state.orderId) await this.set('success', 'Đã có mã đơn. Kiểm tra Maiseat.');
      else {
        let stage: Stage = 'error';
        if (signal.aborted) stage = 'stopped';
        if (uncertain) stage = 'uncertain';
        let message = errorText(error);
        if (signal.aborted) message = uncertain ? 'Đã dừng. Kiểm tra giỏ/đơn trước khi chạy tiếp.' : 'Đã dừng theo yêu cầu.';
        await this.set(stage, message);
      }
    } finally { this.state.busy = false; await this.save(); }
  }
  async submit(runId: string) {
    await this.ready;
    if (this.state.busy || this.state.stage !== 'review' || runId !== this.state.runId || !this.config || !this.selected || !this.state.quote) throw new Error('Không có giỏ phù hợp hoặc đang xử lý.');
    const config = this.config, quote = this.state.quote;
    if (quote.expiresAt && quote.expiresAt <= this.api.now()) { await this.set('uncertain', 'Giỏ đã hết hạn. Kiểm tra Maiseat.'); return this.snapshot(); }
    this.state.busy = true;
    try {
      await this.set('submitting', 'Đang tạo đơn. Không đóng trình duyệt hoặc đặt lại.'); this.requireStorage();
      this.submitDispatched = true;
      const raw = obj(await this.api.call('maiseat/submitOrder', 'POST', {
        sqm: null, selectedCode: '', useCoupon: false, orderServiceMoney: quote.serviceMoney, orderTicketMoney: quote.ticketMoney,
        promotionAmount: null, receivableMoney: quote.totalMoney,
        orderReceiveParam: { exitTicketCert: 1, receiveEmail: config.recipient.email, receivePhone: config.recipient.phone, nationPrefix: config.recipient.nationPrefix }, timeZoneId: 'Asia/Bangkok',
      }));
      const orderId = identifier(raw.orderId); this.state.orderId = orderId; this.state.checkoutUrl = orderLink(orderId);
      await this.set('success', 'Đã tạo đơn. Mở Maiseat để thanh toán.');
      try {
        const payment = obj(await this.api.call('maiseat/payment/method', 'POST', { orderId }));
        const detail = obj(payment.payOrderPriceDetail), expiry = Number(detail.orderFailureTime);
        if (text(detail.orderId) === orderId) this.state.paymentExpiresAt = Number.isFinite(expiry) && expiry > 0 ? expiry : null;
      } catch { this.log('Có mã đơn nhưng chưa đọc được hạn thanh toán.', 'warn'); }
    } catch (error) {
      if (!this.state.orderId) await this.set('uncertain', `${errorText(error)} Không gửi lại; kiểm tra đơn.`);
    } finally { this.state.busy = false; await this.save(); }
    return this.snapshot();
  }
  async stop() {
    await this.ready;
    if (this.state.stage === 'submitting') { this.log('Đã nhận dừng; vẫn chờ kết quả đơn đang gửi.', 'warn'); this.notify(); }
    else if (this.state.busy) this.controller?.abort(new Error('Đã dừng theo yêu cầu'));
    else if (this.state.stage === 'review') await this.set('uncertain', 'Đã dừng. Giỏ có thể còn giữ vé; kiểm tra Maiseat.');
    return this.snapshot();
  }
  async reconcile(orderId: string) {
    await this.ready;
    if (this.state.busy || !this.state.locked) throw new Error('Chỉ đối soát khi lượt đã dừng.');
    this.state.orderId = identifier(orderId); this.state.checkoutUrl = orderLink(orderId);
    await this.set('success', 'Mã đơn do anh nhập; chưa xác minh quyền sở hữu/trạng thái qua API.'); return this.snapshot();
  }
  async acknowledge(confirmed: boolean) {
    await this.ready;
    if (this.state.busy || !confirmed) throw new Error('Dừng và xác nhận đã kiểm tra giỏ/đơn.');
    this.requireStorage(); this.config = undefined; this.selected = undefined;
    this.state = { ...emptySnapshot(), logs: this.state.logs, traces: this.state.traces };
    await this.set('idle', 'Đã đối soát thủ công. Có thể chuẩn bị lượt mới.'); return this.snapshot();
  }
}
function validatePerform(performs: Perform[], target: Target, quantity: number) {
  const perform = performs.find(p => p.id === target.performId);
  if (!perform) throw new Error('Suất đã thay đổi. Tải lại sự kiện.');
  if (perform.reservedSeating) throw new Error('Suất cần chọn ghế. Bản này chỉ chạy vé không chọn ghế.');
  if (!perform.orderLimit || quantity > perform.orderLimit) throw new Error('Vượt giới hạn hoặc chưa công bố giới hạn mua.');
}
export function sameQuote(a: Quote, b: Quote) { return a.totalMoney === b.totalMoney && a.ticketMoney === b.ticketMoney && a.serviceMoney === b.serviceMoney && a.currency === b.currency && a.quantity === b.quantity && a.priceId === b.priceId; }
