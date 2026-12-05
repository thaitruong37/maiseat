import { useState } from 'react';
import { command, friendlyError } from '@/lib/messaging';
import { BrandMark } from '@/lib/ui/Brand';
import Status from '@/lib/ui/Status';
import { useRuntime } from '@/lib/ui/hooks';
export default function Popup() {
  const { state, now, connectionError } = useRuntime();
  const [error, setError] = useState('');
  const engine = state?.engine;
  return <main className="ms-panel ms-popup">
    <header className="ms-header"><span className="ms-mark"><BrandMark/></span><h1>Maiseat Desk</h1></header>
    <div className="ms-body">
      {(connectionError || error) && <p className="ms-error" role="alert">{connectionError || error}</p>}
      {!engine && !connectionError && <p className="ms-empty" role="status">Đang kết nối engine…</p>}
      {engine && (engine.stage !== 'idle' || engine.logs.length > 0 ? <Status key={engine.runId} snapshot={engine} now={now} showEvent onCommand={command}/> : <p className="ms-empty">Chưa có lượt chạy.</p>)}
      <button type="button" className="ms-primary" onClick={() => { setError(''); void command({ type: 'OPEN_TAB', url: 'https://www.maiseat.com/' }).then(() => window.close(), e => setError(friendlyError(e))); }}>Mở Maiseat ↗</button>
    </div>
  </main>;
}
