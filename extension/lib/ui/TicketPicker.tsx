import { useEffect, useId, useRef, useState } from 'react';
import type { Perform, Price, Target } from '../domain/types';
import { appendTargets, moveTarget, numericPrice, searchText, selectionIssue, targetInfo, targetIssue, targetKey, type Catalog } from './ticket-selection';
import { money } from './hooks';

type Pane = 'available' | 'selected';
type Props = { performs: Perform[]; catalog: Catalog; targets: Target[]; quantity: number; disabled: boolean; onLoad(id: string): Promise<Price[]>; onChange(targets: Target[]): void };
export default function TicketPicker(props: Props) {
  const [editing, setEditing] = useState<Pane | null>(null);
  return <div className="ms-ticket-selection">
    <div className="ms-selection-heading"><span>Danh sách ưu tiên <b>{props.targets.length}</b></span><button type="button" className="ms-link" disabled={props.disabled} onClick={() => setEditing('available')}>{props.targets.length ? 'Chỉnh sửa hạng vé' : 'Chọn hạng vé'}</button></div>
    {props.targets.length ? <><ol className="ms-targets" aria-label="Thứ tự ưu tiên">{props.targets.slice(0, 3).map((target, i) => {
      const info = targetInfo(target, props.performs, props.catalog), issue = targetIssue(props.performs, props.catalog, target, props.quantity);
      return <li key={targetKey(target)} data-invalid={Boolean(issue)}><span className="ms-priority">{i + 1}</span><div><b title={info.name}>{info.name}</b><small>{info.show}{info.price ? ` · ${money(info.price.amount, info.price.currency)}` : ''}</small>{issue && <small className="ms-selection-error">{issue}</small>}</div></li>;
    })}</ol>{props.targets.length > 3 && <button type="button" className="ms-link ms-selection-more" disabled={props.disabled} onClick={() => setEditing('selected')}>Xem tất cả {props.targets.length} lựa chọn</button>}</> : <button type="button" className="ms-selection-empty" disabled={props.disabled} onClick={() => setEditing('available')}>Chọn hạng vé</button>}
    {editing && !props.disabled && <PickerDialog {...props} initialPane={editing} onClose={() => setEditing(null)} onApply={targets => { props.onChange(targets); setEditing(null); }}/>} 
  </div>;
}
function PickerDialog({ initialPane, onClose, onApply, ...props }: Props & { initialPane: Pane; onClose(): void; onApply(targets: Target[]): void }) {
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null), search = useRef<HTMLInputElement>(null);
  const loader = useRef(props.onLoad); loader.current = props.onLoad;
  const [draft, setDraft] = useState([...props.targets]);
  const [performId, setPerformId] = useState(props.targets[0]?.performId ?? (props.performs.length === 1 ? props.performs[0]?.id : '') ?? '');
  const [query, setQuery] = useState(''), [pane, setPane] = useState<Pane>(initialPane);
  const [loading, setLoading] = useState(false), [error, setError] = useState('');
  const [dragged, setDragged] = useState<string | null>(null), [dropAt, setDropAt] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  useEffect(() => {
    const dialog = ref.current, root = dialog?.getRootNode();
    const previous = root instanceof ShadowRoot ? root.activeElement : document.activeElement;
    dialog?.showModal(); if (initialPane === 'available') search.current?.focus();
    return () => { dialog?.close(); if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true }); };
  }, []);
  useEffect(() => {
    let active = true;
    setError('');
    if (!performId) { setLoading(false); return; }
    setLoading(true);
    void loader.current(performId).catch(e => { if (active) setError(e instanceof Error ? e.message : 'Không tải được hạng vé.'); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [performId]);
  const terms = searchText(query).split(/\s+/).filter(Boolean);
  const prices = props.catalog[performId] ?? [];
  const perform = props.performs.find(p => p.id === performId);
  const keys = new Set(draft.map(targetKey));
  const rows = prices.filter(price => terms.every(term => searchText(price.name).includes(term))).map(price => {
    const target: Target = { performId: price.performId, priceId: price.id, label: price.name.slice(0, 250) };
    return { price, target, selected: keys.has(targetKey(target)), issue: targetIssue(props.performs, props.catalog, target, props.quantity) };
  });
  const eligible = rows.filter(row => !row.issue);
  const issue = selectionIssue(props.performs, props.catalog, draft, props.quantity);
  const amounts = draft.map(t => props.catalog[t.performId]?.find(p => p.id === t.priceId));
  const canSort = draft.length > 1 && amounts.every(p => numericPrice(p) !== null) && new Set(amounts.map(p => p?.currency)).size === 1;
  function move(from: number, to: number) { setDraft(current => moveTarget(current, from, to)); setAnnouncement(`Đã chuyển lựa chọn ${from + 1} đến vị trí ${to + 1}.`); }
  return <dialog className="ms-ticket-dialog" ref={ref} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); onClose(); }} onKeyDown={event => {
    if (event.key !== 'Tab') return;
    const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled)')].filter(control => control.getClientRects().length > 0);
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey && event.target === first && last) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && event.target === last && first) { event.preventDefault(); first.focus(); }
  }}>
    <header className="ms-picker-header"><div><h2 id={titleId}>Chọn hạng vé</h2></div><button type="button" className="ms-icon" aria-label="Đóng chọn hạng vé" onClick={onClose}>×</button></header>
    <div className="ms-picker-mobile-tabs"><button type="button" aria-pressed={pane === 'available'} onClick={() => setPane('available')}>Hạng vé</button><button type="button" aria-pressed={pane === 'selected'} onClick={() => setPane('selected')}>Đã chọn ({draft.length})</button></div>
    <div className="ms-picker-columns" data-pane={pane}>
      <section className="ms-picker-available" aria-label="Hạng vé có thể chọn"><div className="ms-picker-filters">
        <label>Suất diễn<select value={performId} onChange={event => setPerformId(event.target.value)}><option value="">Chọn suất diễn</option>{props.performs.map(p => <option key={p.id} value={p.id}>{p.name}{p.reservedSeating ? ' · chọn ghế' : ''}</option>)}</select></label>
        <label>Tìm hạng vé<input type="search" ref={search} placeholder="Tên hạng vé…" value={query} onChange={event => setQuery(event.target.value)}/></label>
        <p className="ms-meta"><b>{props.quantity} vé</b> · Tối đa 30 hạng</p>
        <div className="ms-picker-bulk"><button type="button" disabled={loading || Boolean(error) || draft.length >= 30 || !eligible.some(row => !row.selected)} onClick={() => setDraft(current => appendTargets(current, eligible.map(row => row.target)))}>Chọn tất cả kết quả</button><button type="button" disabled={loading || !rows.some(row => row.selected)} onClick={() => { const removed = new Set(rows.map(row => targetKey(row.target))); setDraft(current => current.filter(t => !removed.has(targetKey(t)))); }}>Bỏ chọn kết quả</button></div>
      </div><div className="ms-picker-results" aria-busy={loading}>
        {!performId && <p className="ms-note">Chọn suất diễn.</p>}
        {loading && <p className="ms-empty" role="status">Đang tải hạng vé…</p>}
        {error && <p className="ms-error" role="alert">{error}</p>}
        {!loading && !error && perform?.reservedSeating && <p className="ms-warning">Suất này cần chọn ghế, tool chưa hỗ trợ.</p>}
        {!loading && !error && performId && !rows.length && <p className="ms-empty">Không có kết quả.</p>}
        {!loading && !error && rows.map(({ price, target, selected, issue: rowIssue }) => <label className="ms-picker-option" key={price.id} data-selected={selected} data-disabled={!selected && Boolean(rowIssue)}>
          <input type="checkbox" checked={selected} disabled={!selected && (Boolean(rowIssue) || draft.length >= 30)} onChange={event => { const checked = event.currentTarget.checked; setDraft(current => checked ? appendTargets(current, [target]) : current.filter(t => targetKey(t) !== targetKey(target))); }}/><span><b>{price.name}</b><small>{rowIssue || (price.available ? 'Có thể mua' : 'Chưa mở bán / chưa có vé')}</small></span><strong>{money(price.amount, price.currency)}</strong>
        </label>)}
      </div><p className="ms-picker-result-count">{rows.length} hạng</p></section>
      <section className="ms-picker-selected" aria-label="Sắp xếp ưu tiên"><div className="ms-picker-selected-heading"><h3>Đã chọn <span>{draft.length}</span></h3><select aria-label="Sắp xếp theo giá" title="Chỉ sắp khi các suất đã tải giá và cùng tiền tệ" value="" disabled={!canSort} onChange={event => { const direction = event.target.value === 'asc' ? 1 : -1; setDraft(current => [...current].sort((a, b) => (numericPrice(props.catalog[a.performId]?.find(p => p.id === a.priceId))! - numericPrice(props.catalog[b.performId]?.find(p => p.id === b.priceId))!) * direction)); }}><option value="">Sắp theo giá…</option><option value="asc">Giá tăng dần</option><option value="desc">Giá giảm dần</option></select></div>
        <ol className="ms-picker-priorities">{draft.map((target, index) => { const key = targetKey(target), info = targetInfo(target, props.performs, props.catalog), targetError = targetIssue(props.performs, props.catalog, target, props.quantity); return <li key={key} data-invalid={Boolean(targetError)} data-dragged={dragged === key} data-drop={dropAt === index} onDragOver={event => { if (dragged) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setDropAt(index); } }} onDrop={event => { event.preventDefault(); const from = draft.findIndex(t => targetKey(t) === dragged); if (from >= 0) move(from, index); setDragged(null); setDropAt(null); }}>
          <button type="button" className="ms-icon ms-drag-handle" draggable aria-label={`Kéo lựa chọn ${index + 1}`} onDragStart={event => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', key); setDragged(key); }} onDragEnd={() => { setDragged(null); setDropAt(null); }}>⠿</button><span className="ms-priority">{index + 1}</span><div className="ms-picker-target-name"><b>{info.name}</b><small>{info.show}{info.price ? ` · ${money(info.price.amount, info.price.currency)}` : ''}</small>{targetError && <small className="ms-selection-error">{targetError}</small>}</div>
          <div className="ms-picker-move"><button type="button" className="ms-icon" aria-label={`Đưa lựa chọn ${index + 1} lên đầu`} disabled={index === 0} onClick={() => move(index, 0)}>⇈</button><button type="button" className="ms-icon" aria-label={`Tăng ưu tiên ${index + 1}`} disabled={index === 0} onClick={() => move(index, index - 1)}>↑</button><button type="button" className="ms-icon" aria-label={`Giảm ưu tiên ${index + 1}`} disabled={index === draft.length - 1} onClick={() => move(index, index + 1)}>↓</button><button type="button" className="ms-icon" aria-label={`Bỏ lựa chọn ${index + 1}`} onClick={() => setDraft(current => current.filter(t => targetKey(t) !== key))}>×</button></div>
        </li>; })}</ol>{!draft.length && <p className="ms-empty">Chưa chọn hạng vé.</p>}
      </section>
    </div>
    <footer className="ms-picker-footer">{issue && <p className="ms-warning" role="alert">{issue}</p>}<div className="ms-picker-footer-row"><p><b>{draft.length} lựa chọn</b></p><button type="button" onClick={onClose}>Hủy</button><button type="button" className="ms-primary" disabled={Boolean(issue) || loading} onClick={() => { if (!selectionIssue(props.performs, props.catalog, draft, props.quantity)) onApply(draft); }}>Áp dụng</button></div></footer>
    <span className="ms-sr-only" role="status">{announcement}</span>
  </dialog>;
}
