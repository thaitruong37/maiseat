import { z } from 'zod';
import { browser } from 'wxt/browser';
import { targetSchema, idSchema } from './domain/types';
import { obj } from './domain/event';

export const draftSchema = z.object({
  eventInput: z.string().max(2000).default(''),
  projectId: z.union([idSchema, z.literal('')]).default(''),
  targets: z.array(targetSchema).max(30).default([]),
  quantity: z.number().int().min(1).max(100).default(1),
  recipient: z.object({ email: z.string().max(254), phone: z.string().max(15), nationPrefix: z.string().max(4) }).default({ email: '', phone: '', nationPrefix: '84' }),
  addressId: z.string().max(15).default(''),
});
export const uiSettingsSchema = z.object({ panelOpen: z.boolean().default(true) });
export type UiSettings = z.infer<typeof uiSettingsSchema>;
export type Draft = z.infer<typeof draftSchema>;
export const emptyDraft = (): Draft => draftSchema.parse({});
// Background is the only storage owner. No profile import/export; PII is session-only.
export async function readDraft(): Promise<Draft> {
  const [local, session] = await Promise.all([browser.storage.local.get('ms:selection'), browser.storage.session.get('ms:recipient')]);
  const parsed = draftSchema.safeParse({ ...obj(local['ms:selection']), ...obj(session['ms:recipient']) });
  if (!parsed.success) throw new Error('Cấu hình đã lưu không đọc được. Không tự ghi đè; kiểm tra dữ liệu extension.');
  return parsed.data;
}
export async function saveDraft(draft: Draft) {
  const { recipient, addressId, ...selection } = draftSchema.parse(draft);
  await browser.storage.session.set({ 'ms:recipient': { recipient, addressId } });
  await browser.storage.local.set({ 'ms:selection': selection });
}
export async function readSettings(): Promise<UiSettings> {
  const stored = await browser.storage.local.get('ms:ui');
  return uiSettingsSchema.parse(stored['ms:ui'] ?? {});
}
export async function saveSettings(settings: UiSettings) { await browser.storage.local.set({ 'ms:ui': uiSettingsSchema.parse(settings) }); }
export async function clearRecipient() { await browser.storage.session.remove('ms:recipient'); }
