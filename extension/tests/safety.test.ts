import { describe, expect, it, vi } from 'vitest';
import { Engine, type Journal } from '../lib/runtime/engine';
import { emptySnapshot, huntConfigSchema, snapshotSchema, type EngineSnapshot } from '../lib/domain/types';
import { engineCommandSchema, uiMessageSchema } from '../lib/messaging';
import type { ApiPort } from '../lib/api/client';

const config = () => huntConfigSchema.parse({ projectId: '101', targets: [{ performId: '11', priceId: '21' }], quantity: 1, recipient: { email: 'synthetic@example.invalid', phone: '000000000', nationPrefix: '84' }, addressId: '31', autoSubmit: true });
function fixtures(path: string) {
  switch (path) {
    case 'maiseat/project/detail': return { project: { userProject: { id: 101, title: 'Synthetic event', saleStartTimestamp: Date.now() - 1000 } }, button: { status: 4 } };
    case 'maiseat/v1/perform/list': return { performs: [{ performId: 11, performName: 'Synthetic performance', orderLimit: 2, seatSelectType: 1 }] };
    case 'maiseat/price/list': return [{ performId: 11, priceId: 21, priceName: 'Synthetic tier', priceStatus: 1, button: { status: 4 }, price: { amount: '100', currency: 'USD' } }];
    case 'maiseat/createSession/v2': return true;
    case 'maiseat/item/list': return { cards: [] };
    case 'maiseat/confirmOrder':
    case 'maiseat/refreshOrder': return { emptyShoppingCarts: false, cartGood: { projectId: 101, eventId: 11, goodCount: 1, priceInfoList: [{ priceId: 21, goodCount: 1 }] }, exitTicketCert: 1, ticketCerts: [1], sessionId: 'synthetic-cart', defaultCurrency: 'USD', orderTicketMoney: '100', orderServiceMoney: '0', receivableMoney: '100', preLockOverTimestamp: Date.now() + 600_000 };
    case 'maiseat/submitOrder': return { orderId: 999 };
    case 'maiseat/payment/method': return {};
    default: throw new Error(`Unexpected mock route ${path}`);
  }
}
function mockApi(): ApiPort {
  return {
    profile: { connected: true, nick: 'Synthetic', email: 'synthetic@example.invalid', accountId: 'synthetic-account' }, offset: 0, now: () => Date.now(),
    call: vi.fn(async path => fixtures(path)), syncClock: vi.fn(async () => 0),
    readProfile: vi.fn(async () => ({ connected: true, nick: 'Synthetic', email: 'synthetic@example.invalid', accountId: 'synthetic-account' })),
    addresses: vi.fn(async () => [{ id: '31', email: '', phone: '', name: '', isDefault: true }]),
    hasPriceToken: () => true, clear: vi.fn(),
  };
}
const emptyJournal = (): Journal => ({ load: async () => null, save: async () => undefined });
describe('refactor safety, no browser/network', () => {
  it('removes manual import/connect from public protocol', () => {
    for (const type of ['CONNECT', 'IMPORT_PROFILE', 'ACTIVATE', 'SET_SESSION']) expect(uiMessageSchema.safeParse({ type, input: 'x'.repeat(32), sid: 'x'.repeat(32), key: 'synthetic' }).success).toBe(false);
    expect(engineCommandSchema.safeParse({ type: 'SET_SESSION', sid: 'x'.repeat(32) }).success).toBe(true);
  });
  it('retains a 0.2.0 unknown outcome lock when adding display defaults', async () => {
    const old = { ...emptySnapshot(), stage: 'uncertain', locked: true } as Record<string, unknown>;
    delete old.projectId; delete old.eventName; delete old.quantity;
    const restored = snapshotSchema.parse(old);
    const engine = new Engine(mockApi(), { ...emptyJournal(), load: async () => restored }); await engine.ready;
    expect(engine.snapshot()).toMatchObject({ stage: 'uncertain', locked: true, eventName: '', projectId: null });
    await expect(engine.start(config())).rejects.toThrow(/đối soát/);
  });
  it('keeps known orders across host restart and derives an official URL', async () => {
    const old = { ...emptySnapshot(), stage: 'submitting' as const, busy: true, locked: true, orderId: '999', checkoutUrl: 'https://invalid.example/' };
    const engine = new Engine(mockApi(), { ...emptyJournal(), load: async () => old }); await engine.ready;
    expect(engine.snapshot()).toMatchObject({ stage: 'success', orderId: '999', locked: true, busy: false, checkoutUrl: 'https://www.maiseat.com/en-US/userCenter/order/orderDetail/999' });
  });
  it('never reaches purchase dispatch when initial journal write fails', async () => {
    const api = mockApi(), engine = new Engine(api, { ...emptyJournal(), save: async () => { throw new Error('Synthetic storage failure'); } });
    await expect(engine.start(config())).rejects.toThrow(/nhật ký/);
    expect(api.call).not.toHaveBeenCalled();
    expect(engine.snapshot()).toMatchObject({ locked: true, busy: false, stage: 'uncertain' });
  });
  it('requires journal acknowledgment before reservation', async () => {
    const api = mockApi();
    const engine = new Engine(api, { ...emptyJournal(), save: async s => { if (s.stage === 'reserving') throw new Error('Synthetic storage failure'); } });
    await engine.start(config()); await vi.waitFor(() => expect(engine.snapshot().busy).toBe(false));
    const paths = vi.mocked(api.call).mock.calls.map(([path]) => path);
    expect(paths).not.toContain('maiseat/createSession/v2'); expect(paths).not.toContain('maiseat/submitOrder');
    expect(engine.snapshot().locked).toBe(true);
  });
  it('honors Stop arriving during review journal ACK before auto-submit', async () => {
    const api = mockApi(); let stopped = false; let engine: Engine;
    const journal: Journal = { ...emptyJournal(), save: async (s: EngineSnapshot) => { if (s.stage === 'review' && !stopped) { stopped = true; await engine.stop(); } } };
    engine = new Engine(api, journal); await engine.start(config());
    await vi.waitFor(() => expect(engine.snapshot().busy).toBe(false));
    expect(stopped).toBe(true);
    expect(vi.mocked(api.call).mock.calls.map(([path]) => path)).not.toContain('maiseat/submitOrder');
    expect(engine.snapshot()).toMatchObject({ stage: 'uncertain', locked: true, orderId: null });
  });
});
