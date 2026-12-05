import type { Perform, Price, Project, Quote, HuntConfig, Target } from './types';
export const obj = (v: unknown): Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
export const list = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
export const text = (v: unknown): string => typeof v === 'string' || typeof v === 'number' ? String(v) : '';
export const identifier = (v: unknown): string => { const s = text(v); if (!/^[1-9]\d{0,14}$/.test(s)) throw new Error('ID phản hồi không hợp lệ'); return s; };
export const numeric = (v: unknown): number | null => typeof v === 'number' && Number.isFinite(v) ? v : null;
export function projectId(input: string): string {
  const raw = input.trim();
  if (/^[1-9]\d{0,14}$/.test(raw)) return raw;
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error('Nhập ID hoặc link sự kiện Maiseat'); }
  if (url.protocol !== 'https:' || !['maiseat.com', 'www.maiseat.com'].includes(url.hostname) || url.username || url.password || url.port) throw new Error('Chỉ nhận link HTTPS của Maiseat');
  const id = /\/(?:shows|skuSelect)\/([1-9]\d{0,14})(?:\/|$)/.exec(url.pathname)?.[1] ?? url.searchParams.get('projectId');
  return identifier(id);
}
export function parseProject(raw: unknown): Project {
  const d = obj(raw), p = obj(obj(d.project).userProject), venue = obj(d.venue), button = obj(d.button);
  const id = identifier(p.id);
  if (typeof p.title !== 'string' || !p.title) throw new Error('Thiếu tên sự kiện trong phản hồi');
  let poster = text(p.poster);
  if (!/^https:\/\/(?:svresource|resource)\.maiseat\.com\//.test(poster)) poster = '';
  return { id, title: p.title, venue: text(venue.name), city: text(venue.cityName), poster,
    saleAt: numeric(p.saleStartTimestamp), saleStatus: numeric(button.status) ?? -1, saleLabel: text(button.msgKey), url: `https://www.maiseat.com/en-US/shows/${id}` };
}
export function parsePerforms(raw: unknown): Perform[] {
  const d = obj(raw);
  if (!Array.isArray(d.performs)) throw new Error('Danh sách suất diễn có định dạng chưa hỗ trợ');
  return d.performs.map(v => { const p = obj(v); return { id: identifier(p.performId), name: text(p.performShowTime) || text(p.performName), startsAt: numeric(p.performStartTime) ?? 0,
    orderLimit: numeric(p.orderLimit), reservedSeating: p.seatSelectType === 0 }; });
}
export function parsePrices(raw: unknown, performId: string): Price[] {
  if (!Array.isArray(raw)) throw new Error('Danh sách hạng vé có định dạng chưa hỗ trợ');
  return raw.map(v => { const p = obj(v), price = obj(p.price), button = obj(p.button);
    if (text(p.performId) !== performId) throw new Error('Suất diễn của hạng vé không khớp');
    return { id: identifier(p.priceId), performId, name: text(p.priceName), amount: text(price.amountDesc ?? price.amount), currency: text(price.currencyCode ?? price.currency), available: p.priceStatus === 1 && button.status === 4, status: numeric(button.status) ?? -1 };
  });
}
function money(v: unknown): string {
  if (typeof v !== 'string' || !/^\d+(?:\.\d{1,4})?$/.test(v) || !Number.isFinite(Number(v))) throw new Error('Số tiền từ Maiseat không hợp lệ');
  return v;
}
/** Never submit a cart that silently changed the intended event, tier or quantity. */
export function parseQuote(raw: unknown, config: HuntConfig, target: Target): Quote {
  const d = obj(raw), cart = obj(d.cartGood), prices = list(cart.priceInfoList), p = obj(prices[0]);
  if (d.emptyShoppingCarts !== false || text(cart.projectId) !== config.projectId || text(cart.eventId) !== target.performId || prices.length !== 1 || text(p.priceId) !== target.priceId || p.goodCount !== config.quantity || cart.goodCount !== config.quantity) throw new Error('Giỏ trả về không đúng cấu hình. Kiểm tra giỏ trên Maiseat.');
  if (d.exitTicketCert !== 1 || !list(d.ticketCerts).includes(1)) throw new Error('Chỉ hỗ trợ vé điện tử qua email (ticketCert=1).');
  if (!text(d.sessionId)) throw new Error('Thiếu phiên giỏ hàng');
  const seats = list(p.fullNameSeatInfoList).map(text);
  const expiry = numeric(d.preLockOverTimestamp);
  return { projectId: config.projectId, performId: target.performId, priceId: target.priceId, quantity: config.quantity, currency: text(d.defaultCurrencyCode ?? d.defaultCurrency),
    ticketMoney: money(d.orderTicketMoney), serviceMoney: money(d.orderServiceMoney), totalMoney: money(d.receivableMoney), expiresAt: expiry, seats };
}
export function orderLink(orderId: string): string { return `https://www.maiseat.com/en-US/userCenter/order/orderDetail/${identifier(orderId)}`; }
