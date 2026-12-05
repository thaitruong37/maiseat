import type { Desk } from '@/lib/ui/useDesk';
import { command } from '@/lib/messaging';
export async function exportDiagnostics() {
  const data = await command({ type: 'GET_LOGS' });
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'maiseat-diagnostics.json'; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export default function LogTab({ desk }: { desk: Desk }) {
  const engine = desk.state?.engine;
  return <>{engine?.logs.length ? <ol className="ms-logs">{[...engine.logs].reverse().map((log, i) => <li key={`${log.at}:${i}`} data-level={log.level}><time>{new Date(log.at).toLocaleTimeString('vi-VN', { hour12: false })}</time><div><span>{log.message}</span></div></li>)}</ol> : <p className="ms-empty">Chưa có nhật ký.</p>}
    {Boolean(engine?.traces.length) && <details className="ms-traces"><summary>Request API gần đây</summary>{[...(engine?.traces ?? [])].reverse().map((trace, i) => <p key={`${trace.at}:${i}`}><code>{trace.method} {trace.path}</code><br/>{trace.status} · {trace.code} · {trace.ms} ms</p>)}</details>}
  </>;
}
