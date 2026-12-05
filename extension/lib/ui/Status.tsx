import { useState } from 'react';
import { STAGE_LABEL, type EngineSnapshot } from '../domain/types';
import { friendlyError, type UiMessage } from '../messaging';
import { countdown, dateTime, money } from './hooks';

type Props = { snapshot: EngineSnapshot; now: number; showEvent?: boolean; onCommand(message: UiMessage): Promise<unknown> };
const orderList = 'https://www.maiseat.com/en-US/userCenter/order/orderList';
const steps = ['Mở bán', 'Giữ vé', 'Tạo đơn', 'Thanh toán'];
export default function Status({ snapshot: s, now, showEvent = false, onCommand }: Props) {
  const [pending, setPending] = useState(''), [error, setError] = useState('');
  const [order, setOrder] = useState(''), [checked, setChecked] = useState(false), [copied, setCopied] = useState(false);
  async function execute(message: UiMessage) {
    if (pending && message.type !== 'STOP_HUNT') return;
    setPending(message.type); setError('');
    try { await onCommand(message); } catch (e) { setError(friendlyError(e)); }
    finally { setPending(''); }
  }
  let tone = 'idle';
  if (s.busy || s.stage === 'review') tone = 'active';
  if (s.stage === 'success') tone = 'success';
  if (s.stage === 'uncertain') tone = 'warning';
  if (s.stage === 'error') tone = 'danger';
  let step = 0;
  if (s.stage === 'reserving' || s.stage === 'review' || s.quote) step = 1;
  if (s.stage === 'submitting') step = 2;
  if (s.orderId) step = 3;
  const quoteExpired = Boolean(s.quote?.expiresAt && s.quote.expiresAt <= now);
  const canRecover = s.locked && !s.busy && s.stage !== 'review';
  return <section className="ms-status" data-tone={tone} aria-label="Trạng thái lượt mua">
    <div className="ms-status-head"><span className="ms-dot"/><strong>{STAGE_LABEL[s.stage]}</strong>{showEvent && s.eventName && <small title={s.eventName}>{s.eventName}</small>}</div>
    {(s.busy || s.locked || s.orderId) && <ol className="ms-steps" aria-label="Tiến trình">{steps.map((label, i) => <li key={label} className={i < step ? 'done' : i === step ? 'current' : ''} aria-current={i === step ? 'step' : undefined}>{label}</li>)}</ol>}
    {s.stage === 'waiting' && s.saleAt && <div className="ms-big"><span>Mở bán sau</span><strong>{countdown(s.saleAt - now)}</strong><small>{dateTime(s.saleAt)}</small></div>}
    <p className="ms-meta" aria-live="polite">{s.message}</p>
    {s.quote && <dl className="ms-quote"><div><dt>Số vé</dt><dd>{s.quote.quantity}</dd></div><div><dt>Tiền vé</dt><dd>{s.quote.ticketMoney}</dd></div><div><dt>Phí</dt><dd>{s.quote.serviceMoney}</dd></div><div className="ms-total"><dt>Tổng</dt><dd>{money(s.quote.totalMoney, s.quote.currency)}</dd></div></dl>}
    {s.stage === 'review' && <>
      {s.quote?.expiresAt && <p className={quoteExpired ? 'ms-warning' : 'ms-meta'}>{quoteExpired ? 'Giỏ đã hết hạn. Kiểm tra trên Maiseat.' : `Còn ${countdown(s.quote.expiresAt - now)} để tạo đơn`}</p>}
      <button className="ms-primary" disabled={s.busy || Boolean(pending) || quoteExpired} onClick={() => void execute({ type: 'SUBMIT', runId: s.runId })}>Xác nhận giá & tạo đơn</button>
    </>}
    {s.orderId && <div className="ms-order"><div className="ms-row"><span className="ms-meta">Mã đơn</span><span>{s.quote?.quantity ?? s.quantity ?? '—'} vé</span></div><strong>{s.orderId}</strong>{s.paymentExpiresAt && <p className="ms-meta">Thanh toán trước {dateTime(s.paymentExpiresAt)}</p>}
      <div className="ms-actions"><button className="ms-primary" disabled={Boolean(pending)} onClick={() => void execute({ type: 'OPEN_TAB', url: s.checkoutUrl || orderList })}>Mở thanh toán ↗</button>{s.checkoutUrl && <button className="ms-shrink" onClick={() => { void navigator.clipboard.writeText(s.checkoutUrl!).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => setError('Không chép được. Dùng nút Mở thanh toán.')); }}>{copied ? 'Đã chép' : 'Chép link'}</button>}</div>
    </div>}
    {(s.busy || s.stage === 'review') && <div className="ms-actions"><button onClick={() => void execute({ type: 'STOP_HUNT' })}>{s.stage === 'submitting' ? 'Dừng sau kết quả' : 'Dừng'}</button>{s.locked && !s.orderId && <button disabled={Boolean(pending)} onClick={() => void execute({ type: 'OPEN_TAB', url: orderList })}>Kiểm tra đơn ↗</button>}</div>}
    {canRecover && <section className="ms-recovery" aria-label="Đối soát lượt trước">
      {s.stage === 'uncertain' && <><b>Đối soát lần đặt trước</b><button disabled={Boolean(pending)} onClick={() => void execute({ type: 'OPEN_TAB', url: orderList })}>Kiểm tra đơn Maiseat ↗</button><div className="ms-inline"><input aria-label="Mã đơn đã tìm thấy" placeholder="Mã đơn nếu đã tìm thấy" inputMode="numeric" value={order} onChange={event => setOrder(event.target.value)}/><button disabled={Boolean(pending) || !/^[1-9]\d{0,14}$/.test(order)} onClick={() => void execute({ type: 'RECONCILE', orderId: order })}>Ghi nhận</button></div></>}
      <label className="ms-check"><input type="checkbox" checked={checked} onChange={event => setChecked(event.target.checked)}/>Tôi đã kiểm tra giỏ/đơn; lượt mới có thể mua thêm vé.</label><button disabled={!checked || Boolean(pending)} onClick={() => void execute({ type: 'ACKNOWLEDGE', confirmed: true })}>Cho phép lượt mới</button>
    </section>}
    {error && <p className="ms-error" role="alert">{error}</p>}
  </section>;
}
