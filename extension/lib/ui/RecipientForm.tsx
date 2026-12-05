import type { Desk } from './useDesk';
export default function RecipientForm({ desk }: { desk: Desk }) {
  const recipient = desk.draft.recipient;
  return <div className="ms-stack"><fieldset className="ms-section" disabled={desk.blocked} aria-label="Người nhận vé">
    <legend>Người nhận vé</legend>
    {!desk.state?.profile.connected && <p className="ms-note">Cần tải phiên Maiseat.</p>}
    <label>Email nhận vé<input autoComplete="off" type="email" value={recipient.email} onChange={event => desk.patch({ recipient: { ...recipient, email: event.target.value } })}/></label>
    <div className="ms-phone"><label>Mã quốc gia<input inputMode="numeric" value={recipient.nationPrefix} onChange={event => desk.patch({ recipient: { ...recipient, nationPrefix: event.target.value.replace(/\D/g, '').slice(0, 4) } })}/></label><label>Số điện thoại<input autoComplete="off" type="tel" value={recipient.phone} onChange={event => desk.patch({ recipient: { ...recipient, phone: event.target.value.replace(/\D/g, '').slice(0, 15) } })}/></label></div>
  </fieldset><fieldset className="ms-section" disabled={desk.blocked} aria-label="Địa chỉ đã lưu"><legend>Địa chỉ trên Maiseat<button type="button" className="ms-link" disabled={!desk.state?.profile.connected} onClick={() => void desk.act('Tải địa chỉ', desk.loadAddresses)}>Tải lại</button></legend>
    <label>Địa chỉ nhận vé<select value={desk.draft.addressId} disabled={!desk.addresses.length} onChange={event => desk.patch({ addressId: event.target.value })}><option value="">Chọn địa chỉ</option>{desk.draft.addressId && !desk.addresses.some(a => a.id === desk.draft.addressId) && <option value={desk.draft.addressId}>Địa chỉ #{desk.draft.addressId} · cần tải lại</option>}{desk.addresses.map(address => <option key={address.id} value={address.id}>{address.name || 'Người nhận'} · {address.email || address.phone} (#{address.id})</option>)}</select></label>
    {!desk.addresses.length && <p className="ms-meta">Chưa có địa chỉ. Bấm Tải lại.</p>}
  </fieldset></div>;
}
