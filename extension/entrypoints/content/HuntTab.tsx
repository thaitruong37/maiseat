import { useId, useState } from 'react';
import type { Desk } from '@/lib/ui/useDesk';
import TicketPicker from '@/lib/ui/TicketPicker';
import { dateTime } from '@/lib/ui/hooks';
export default function HuntTab({ desk }: { desk: Desk }) {
  const quantityId = useId();
  const [quantityDraft, setQuantityDraft] = useState<string | null>(null);
  const profile = desk.state?.profile;
  const reloadingSession = desk.working === 'Tải phiên';
  const accountLabel = profile?.connected ? profile.email || profile.nick || 'Đã đăng nhập' : 'Chưa có phiên';
  const locationLabel = desk.project ? [desk.project.city, desk.project.venue].filter(Boolean).join(' · ') : '';
  return <div className="ms-stack">
    <fieldset className="ms-section" disabled={desk.blocked} aria-label="Sự kiện"><legend>Sự kiện</legend>
      <div className="ms-inline"><input aria-label="Link hoặc ID sự kiện Maiseat" placeholder="Link hoặc ID sự kiện Maiseat" value={desk.draft.eventInput} onChange={event => desk.patch({ eventInput: event.target.value })} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void desk.act('Tải sự kiện', desk.scan); } }}/><button type="button" disabled={!desk.draft.eventInput.trim()} aria-busy={desk.loadingEvent} onClick={() => void desk.act('Tải sự kiện', desk.scan)}>{desk.loadingEvent ? 'Đang tải…' : desk.contextMatches ? 'Tải lại' : 'Tải'}</button></div>
      {desk.eventContext === 'stale' && <p className="ms-meta" role="status">Link đã đổi — tải lại sự kiện.</p>}
      {desk.contextMatches && desk.project && <div className="ms-event">
        <div className="ms-event-title"><strong>{desk.project.title}</strong></div>
        <div className="ms-event-meta"><span className="ms-pill ok" role="status">Đã tải</span>{desk.project.saleAt != null && <span>Mở bán {dateTime(desk.project.saleAt)}</span>}{desk.project.saleStatus === 4 && <span>Đang mở bán</span>}</div>
        {locationLabel && <p className="ms-meta">{locationLabel}</p>}
      </div>}
      <div className="ms-account">
        <span className={`ms-pill ${profile?.connected ? 'ok' : 'bad'}`} title={accountLabel}>{accountLabel}</span>
        <button type="button" className="ms-icon ms-session-reload" disabled={desk.blocked} aria-label="Tải phiên đăng nhập từ website" title={reloadingSession ? 'Đang tải phiên đăng nhập…' : 'Tải phiên đăng nhập từ website'} aria-busy={reloadingSession} onClick={() => void desk.act('Tải phiên', desk.reloadSession)}><span aria-hidden="true">↻</span></button>
        {profile?.connected && <button type="button" className="ms-link" onClick={() => void desk.act('Quên phiên', desk.disconnect)}>Quên phiên</button>}
      </div>
    </fieldset>
    {desk.contextMatches && desk.project && <fieldset className="ms-section" disabled={desk.blocked} aria-label="Vé"><legend>Vé</legend>
      <TicketPicker key={desk.project.id} performs={desk.performs} catalog={desk.catalog} targets={desk.draft.targets} quantity={desk.draft.quantity} disabled={desk.blocked || !desk.contextMatches} onLoad={desk.loadPrices} onChange={targets => desk.patch({ targets })}/>
      <div className="ms-grid"><div className="ms-field"><span id={quantityId} className="ms-label">Số vé</span><div className="ms-qty"><button type="button" aria-label="Giảm số vé" disabled={desk.draft.quantity <= 1} onClick={() => { setQuantityDraft(null); desk.patch({ quantity: desk.draft.quantity - 1 }); }}>−</button><input type="number" inputMode="numeric" aria-labelledby={quantityId} min={1} max={desk.limit} value={quantityDraft ?? desk.draft.quantity} onChange={event => { const raw = event.target.value, value = Number(raw); setQuantityDraft(raw); if (Number.isInteger(value) && value >= 1 && value <= desk.limit) desk.patch({ quantity: value }); }} onBlur={() => setQuantityDraft(null)}/><button type="button" aria-label="Tăng số vé" disabled={desk.draft.quantity >= desk.limit} onClick={() => { setQuantityDraft(null); desk.patch({ quantity: desk.draft.quantity + 1 }); }}>+</button></div></div><label>Tạo đơn<select value={desk.autoSubmit ? 'auto' : 'review'} onChange={event => desk.setAutoSubmit(event.target.value === 'auto')}><option value="review">Xác nhận giá trước</option><option value="auto">Tự động nếu cùng giá</option></select></label></div>
    </fieldset>}
  </div>;
}
