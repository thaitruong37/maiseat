import { z } from 'zod';
import { browser } from 'wxt/browser';
import { draftSchema, uiSettingsSchema } from './settings';
import { huntConfigSchema, idSchema, profileSchema, snapshotSchema, type EventInspection } from './domain/types';

export const uiMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('GET_STATE') }),
  z.object({ type: z.literal('READ_DRAFT') }),
  z.object({ type: z.literal('READ_EVENT'), projectId: idSchema }),
  z.object({ type: z.literal('SAVE_DRAFT'), draft: draftSchema }),
  z.object({ type: z.literal('READ_SETTINGS') }),
  z.object({ type: z.literal('SAVE_SETTINGS'), settings: uiSettingsSchema }),
  z.object({ type: z.literal('RELOAD_SESSION') }),
  z.object({ type: z.literal('DISCONNECT') }),
  z.object({ type: z.literal('INSPECT_EVENT'), input: z.string().min(1).max(2000) }),
  z.object({ type: z.literal('GET_PRICES'), projectId: idSchema, performId: idSchema }),
  z.object({ type: z.literal('GET_ADDRESSES') }),
  z.object({ type: z.literal('CHECK'), config: huntConfigSchema }),
  z.object({ type: z.literal('START_HUNT'), config: huntConfigSchema }),
  z.object({ type: z.literal('SUBMIT'), runId: z.string().uuid() }),
  z.object({ type: z.literal('STOP_HUNT') }),
  z.object({ type: z.literal('RECONCILE'), orderId: idSchema }),
  z.object({ type: z.literal('ACKNOWLEDGE'), confirmed: z.literal(true) }),
  z.object({ type: z.literal('GET_LOGS') }),
  z.object({ type: z.literal('OPEN_TAB'), url: z.string().url().max(2000) }),
]);
export type UiMessage = z.infer<typeof uiMessageSchema>;
// Only background can forward SET_SESSION. It is intentionally absent from the UI schema.
export const engineCommandSchema = z.union([uiMessageSchema, z.object({ type: z.literal('SET_SESSION'), sid: z.string().regex(/^[a-zA-Z0-9_.-]{16,512}$/) })]);
export type EngineCommand = z.infer<typeof engineCommandSchema>;
export const appStateSchema = z.object({
  engine: snapshotSchema,
  profile: profileSchema,
  engineAlive: z.boolean(),
});
export type AppState = z.infer<typeof appStateSchema>;
export type InspectResult = EventInspection;
export type ResponseEnvelope<T = unknown> = { ok: true; data: T } | { ok: false; error: string };
export const internalSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('READ_BOOT') }),
  z.object({ type: z.literal('SAVE_JOURNAL'), snapshot: snapshotSchema }),
  z.object({ type: z.literal('PREPARE_HEADERS'), csrf: z.string().regex(/^(?:[a-zA-Z0-9_-]{16,256})?$/) }),
  z.object({ type: z.literal('SAVE_SID'), sid: z.string().regex(/^(?:[a-zA-Z0-9_.-]{16,512})?$/) }),
  z.object({ type: z.literal('ENGINE_UPDATE'), snapshot: snapshotSchema, profile: appStateSchema.shape.profile }),
]);
export type InternalMessage = z.infer<typeof internalSchema>;
export interface BootState { journal: z.infer<typeof snapshotSchema> | null; sid: string }
export const UI_TARGET = 'maiseat/ui';
export const ENGINE_TARGET = 'maiseat/engine';
export const BG_TARGET = 'maiseat/background';
export function friendlyError(error: unknown): string {
  const message = error instanceof Error ? error.message : 'Lệnh chưa hoàn tất';
  if (error instanceof z.ZodError) return 'Dữ liệu không hợp lệ. Kiểm tra lại cấu hình.';
  return /context invalidated|Receiving end|message port closed/i.test(message) ? 'Extension vừa tải lại. Tải lại trang Maiseat; nếu đã bấm mua, kiểm tra giỏ/đơn trước.' : message;
}
/** No retries: losing an RPC response does not prove the purchase was not sent. */
export async function command<T = unknown>(message: UiMessage): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const response = await Promise.race([
      browser.runtime.sendMessage({ target: UI_TARGET, ...message }) as Promise<ResponseEnvelope<T> | undefined>,
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Nền chưa trả kết quả. Nếu đã bấm mua, không gửi lại; kiểm tra giỏ/đơn.')), 130_000); }),
    ]);
    if (!response?.ok) throw new Error(response && !response.ok ? response.error : 'Không nhận được phản hồi nền.');
    return response.data;
  } catch (error) { throw new Error(friendlyError(error)); }
  finally { clearTimeout(timer); }
}
export const getState = async () => appStateSchema.parse(await command({ type: 'GET_STATE' }));
