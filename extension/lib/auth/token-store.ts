import { browser } from 'wxt/browser';
import { z } from 'zod';
export const sidSchema = z.string().regex(/^[a-zA-Z0-9_.-]{16,512}$/);
const SESSION = 'ms:sid';
const CAPTURE = 'ms:captured';
export async function readSid(): Promise<string> {
  const got = await browser.storage.session.get(SESSION);
  const parsed = sidSchema.safeParse(got[SESSION]);
  return parsed.success ? parsed.data : '';
}
export async function writeSid(sid: string): Promise<void> { await browser.storage.session.set({ [SESSION]: sidSchema.parse(sid) }); }
export async function clearSid(): Promise<void> { await browser.storage.session.remove(SESSION); }
const captureSchema = z.record(z.string(), z.object({ sid: sidSchema, at: z.number() }));
export async function captureSid(tabId: number, sid: string): Promise<void> {
  const got = await browser.storage.session.get(CAPTURE);
  const all = captureSchema.safeParse(got[CAPTURE]);
  const current = all.success ? all.data : {};
  current[String(tabId)] = { sid: sidSchema.parse(sid), at: Date.now() };
  const entries = Object.entries(current).filter(([, v]) => Date.now() - v.at < 30 * 60_000).slice(-30);
  await browser.storage.session.set({ [CAPTURE]: Object.fromEntries(entries) });
}
export async function readCaptured(tabId: number): Promise<string> {
  const got = await browser.storage.session.get(CAPTURE);
  const parsed = captureSchema.safeParse(got[CAPTURE]);
  const value = parsed.success ? parsed.data[String(tabId)] : undefined;
  if (!value || Date.now() - value.at > 30 * 60_000) throw new Error('Chưa bắt được phiên ở tab này. Đăng nhập Maiseat, tải lại trang rồi bấm Tải phiên.');
  return value.sid;
}
