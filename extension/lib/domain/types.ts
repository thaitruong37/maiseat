import { z } from 'zod';

export const idSchema = z.string().regex(/^[1-9]\d{0,14}$/, 'ID phải là số dương');
export const targetSchema = z.object({ performId: idSchema, priceId: idSchema, label: z.string().max(250).default('') });
export const recipientSchema = z.object({
  email: z.email().max(254),
  phone: z.string().regex(/^\d{6,15}$/, 'Điện thoại cần 6-15 chữ số'),
  nationPrefix: z.string().regex(/^\d{1,4}$/, 'Mã quốc gia không hợp lệ'),
});
export const huntConfigSchema = z.object({
  projectId: idSchema,
  targets: z.array(targetSchema).min(1, 'Chọn ít nhất một hạng vé').max(30),
  quantity: z.number().int().min(1).max(100),
  recipient: recipientSchema,
  addressId: idSchema,
  autoSubmit: z.boolean().default(false),
});
export type HuntConfig = z.infer<typeof huntConfigSchema>;
export type Target = z.infer<typeof targetSchema>;
export interface Project { id: string; title: string; venue: string; city: string; poster: string; saleAt: number | null; saleStatus: number; saleLabel: string; url: string }
export interface Perform { id: string; name: string; startsAt: number; orderLimit: number | null; reservedSeating: boolean }
export interface EventInspection { project: Project; performs: Perform[]; serverNow: number }
export interface Price { id: string; performId: string; name: string; amount: string; currency: string; available: boolean; status: number }
export const profileSchema = z.object({
  connected: z.boolean(), nick: z.string().max(1000), email: z.union([z.literal(''), z.email().max(254)]),
  // Memory-only identity from userInfo.mixId; never a SID or recipient field.
  accountId: z.string().max(512).default(''),
});
export type Profile = z.infer<typeof profileSchema>;
export interface Address { id: string; email: string; phone: string; name: string; isDefault: boolean }
export const quoteSchema = z.object({
  projectId: idSchema, performId: idSchema, priceId: idSchema, quantity: z.number().int().min(1).max(100),
  currency: z.string().max(20), ticketMoney: z.string().max(40), serviceMoney: z.string().max(40), totalMoney: z.string().max(40),
  expiresAt: z.number().finite().nullable(), seats: z.array(z.string().max(250)).max(100),
});
export type Quote = z.infer<typeof quoteSchema>;
export const stages = ['idle', 'checking', 'waiting', 'reserving', 'review', 'submitting', 'success', 'stopped', 'error', 'uncertain'] as const;
export type Stage = typeof stages[number];
export const logSchema = z.object({ at: z.number().finite(), level: z.enum(['info', 'warn', 'error']), message: z.string().max(1000) });
export const traceSchema = z.object({ at: z.number().finite(), method: z.enum(['GET', 'POST']), path: z.string().max(100), status: z.number().int(), ms: z.number().nonnegative(), code: z.string().max(40) });
export type Trace = z.infer<typeof traceSchema>;
export const snapshotSchema = z.object({
  runId: z.string().max(80), stage: z.enum(stages), message: z.string().max(1000),
  // Defaults preserve 0.2.0 journals, including any outstanding order/recovery lock.
  projectId: idSchema.nullable().default(null), eventName: z.string().max(500).default(''), quantity: z.number().int().min(1).max(100).nullable().default(null),
  saleAt: z.number().finite().nullable(), quote: quoteSchema.nullable(), orderId: idSchema.nullable(),
  checkoutUrl: z.string().max(1000).nullable(), paymentExpiresAt: z.number().finite().nullable(),
  logs: z.array(logSchema).max(150), traces: z.array(traceSchema).max(100),
  serverNow: z.number().finite(), busy: z.boolean(), locked: z.boolean(),
});
export type EngineSnapshot = z.infer<typeof snapshotSchema>;
export const emptySnapshot = (): EngineSnapshot => ({ runId: '', stage: 'idle', message: 'Sẵn sàng', projectId: null, eventName: '', quantity: null, saleAt: null, quote: null, orderId: null, checkoutUrl: null, paymentExpiresAt: null, logs: [], traces: [], serverNow: Date.now(), busy: false, locked: false });
export const blankProfile = (): Profile => ({ connected: false, nick: '', email: '', accountId: '' });
export const STAGE_LABEL: Record<Stage, string> = { idle: 'Sẵn sàng', checking: 'Kiểm tra', waiting: 'Canh giờ', reserving: 'Giữ vé', review: 'Xác nhận giá', submitting: 'Tạo đơn', success: 'Đã có đơn', stopped: 'Đã dừng', error: 'Cần kiểm tra', uncertain: 'Cần đối soát' };
