import { useEffect, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import { useDesk } from '@/lib/ui/useDesk';
import { BrandMark } from '@/lib/ui/Brand';
import Status from '@/lib/ui/Status';
import RecipientForm from '@/lib/ui/RecipientForm';
import { command } from '@/lib/messaging';
import HuntTab from './HuntTab';
import LogTab, { exportDiagnostics } from './LogTab';

type Tab = 'hunt' | 'form' | 'logs';
export default function App({ initialInput = '' }: { initialInput?: string }) {
  const desk = useDesk(initialInput);
  const [tab, setTab] = useState<Tab>('hunt');
  const body = useRef<HTMLDivElement>(null);
  const engine = desk.state?.engine;
  const held = Boolean(engine?.busy || engine?.locked);
  const version = browser.runtime.getManifest().version;
  useEffect(() => {
    if (engine && ['review', 'uncertain', 'success', 'error'].includes(engine.stage)) { setTab('hunt'); body.current?.scrollTo({ top: 0 }); }
  }, [engine?.stage]);
  const message = desk.connectionError || desk.error;
  if (!desk.loaded && !message) return null;
  if (!desk.open) return <button className={`ms-launcher ${engine?.busy ? 'running' : ''}`} onClick={desk.toggleOpen} aria-label="Mở Maiseat Desk"><BrandMark/></button>;
  const tabs: [Tab, string, boolean][] = [['hunt', 'Săn vé', false], ['form', 'Biểu mẫu', !desk.receiverValid], ['logs', 'Nhật ký', false]];
  return <aside className="ms-panel" aria-label="Maiseat Desk">
    <header className="ms-header"><span className="ms-mark"><BrandMark/></span><h1>Maiseat Desk <small>v{version}</small></h1><button onClick={desk.toggleOpen} aria-label="Thu gọn Maiseat Desk" title="Thu gọn">−</button></header>
    <nav className="ms-tabs" role="tablist" aria-label="Chức năng">{tabs.map(([key, label, badge]) => <button key={key} role="tab" id={`ms-tab-${key}`} aria-controls={`ms-pane-${key}`} aria-selected={tab === key} onClick={() => setTab(key)}>{label}{badge && <span className="ms-badge" aria-hidden="true"/>}</button>)}</nav>
    <div className="ms-body" ref={body}>
      {engine && tab !== 'logs' && (tab === 'hunt' || engine.busy) && (engine.stage !== 'idle' || engine.logs.length > 0) && <Status key={engine.runId} snapshot={engine} now={desk.now} showEvent onCommand={command}/>}
      <section id="ms-pane-hunt" role="tabpanel" aria-labelledby="ms-tab-hunt" hidden={tab !== 'hunt'}>{!held && <HuntTab desk={desk}/>}</section>
      <section id="ms-pane-form" role="tabpanel" aria-labelledby="ms-tab-form" hidden={tab !== 'form'}><RecipientForm desk={desk}/></section>
      <section id="ms-pane-logs" role="tabpanel" aria-labelledby="ms-tab-logs" hidden={tab !== 'logs'}><LogTab desk={desk}/></section>
      {desk.working && !desk.loadingEvent && <p className="ms-meta" role="status">{desk.working}…</p>}
    </div>
    <footer className="ms-footer">
      {message && <p className="ms-error" role="alert"><span>{message}</span>{desk.error && !desk.connectionError && <button aria-label="Ẩn thông báo lỗi" onClick={desk.clearError}>×</button>}</p>}
      {tab === 'hunt' && !held && <>{desk.setupWarning && <p className="ms-blocker"><span>{desk.setupWarning}</span>{desk.setupWarning === 'Thiếu thông tin nhận vé.' && <button type="button" className="ms-link" onClick={() => setTab('form')}>Điền</button>}</p>}<div className="ms-bar"><button disabled={!desk.canRun} onClick={() => void desk.act('Kiểm tra cấu hình', () => desk.start(true))}>Kiểm tra</button><button className="ms-primary" disabled={!desk.canRun} onClick={() => void desk.act('Bắt đầu', () => desk.start(false))}>Bắt đầu săn vé</button></div></>}
      {tab === 'form' && <div className="ms-bar"><span className={`ms-meta ${desk.saved && desk.receiverValid ? 'ms-ok' : ''}`}>{desk.saved && desk.receiverValid ? 'Đã lưu trong phiên' : 'Kiểm tra thông tin nhận vé'}</span><button className="ms-primary" disabled={desk.blocked || !desk.receiverValid} onClick={() => void desk.act('Lưu thông tin', desk.saveForm)}>Lưu thông tin</button></div>}
      {tab === 'logs' && <div className="ms-bar"><span className="ms-meta">{engine?.logs.length ?? 0} dòng nhật ký</span><button className="ms-shrink" disabled={!engine?.logs.length || Boolean(desk.working)} onClick={() => void desk.act('Xuất nhật ký', exportDiagnostics)}>Xuất nhật ký</button></div>}
    </footer>
  </aside>;
}
