import { describe, expect, it } from 'vitest';
import { emptyDraft, type Draft } from '../lib/settings';
import type { EventInspection } from '../lib/domain/types';
import { uiMessageSchema } from '../lib/messaging';
import { InspectionCache } from '../lib/runtime/inspection-cache';
import { eventContext, selectionAfterInspection, visibleSetupBlocker } from '../lib/ui/event-context';

const inspection = (id = '18796'): EventInspection => ({
  project: { id, title: `Synthetic event ${id}`, venue: 'Synthetic venue', city: '', poster: '', saleAt: null, saleStatus: 0, saleLabel: '', url: `https://www.maiseat.com/en-US/shows/${id}` },
  performs: [{ id: '11', name: 'Synthetic performance', startsAt: 0, orderLimit: 2, reservedSeating: false }], serverNow: 1000,
});
const draft = (overrides: Partial<Draft> = {}): Draft => ({
  ...emptyDraft(), eventInput: 'https://www.maiseat.com/vi-VN/shows/18796', projectId: '18796',
  targets: [{ performId: '11', priceId: '21', label: 'Synthetic tier' }], ...overrides,
});

describe('event readiness and visible setup messages, pure state only', () => {
  it('does not treat an auto-filled URL or saved event ID alone as loaded metadata', () => {
    expect(eventContext(emptyDraft(), null)).toBe('empty');
    expect(eventContext(draft(), null)).toBe('empty');
    expect(visibleSetupBlocker('empty', 'Tải sự kiện trước khi bắt đầu.', false, false)).toBe('');
  });

  it.each([
    '18796', ' https://www.maiseat.com/vi-VN/shows/18796 ',
    'https://www.maiseat.com/en-US/shows/18796', 'https://www.maiseat.com/vi-VN/skuSelect/18796',
  ])('uses the same ready state for valid aliases of the loaded event: %s', eventInput => {
    expect(eventContext(draft({ eventInput }), inspection())).toBe('ready');
  });

  it.each(['', 'invalid URL', 'https://www.maiseat.com/vi-VN/shows/18797', 'https://invalid.example/shows/18796'])('marks changed or invalid input as stale: %s', eventInput => {
    expect(eventContext(draft({ eventInput }), inspection())).toBe('stale');
    expect(visibleSetupBlocker('stale', 'Tải sự kiện trước khi bắt đầu.', false, false)).toBe('');
  });

  it('never allows a draft for a different event to match the displayed metadata', () => {
    expect(eventContext(draft({ projectId: '18797' }), inspection())).toBe('stale');
  });

  it('applies a successful inspection atomically, preserving same-event priorities and the input object', () => {
    const before = draft(), result = inspection(), next = selectionAfterInspection(before, result);
    expect(next.projectId).toBe(result.project.id);
    expect(next.eventInput).toBe(result.project.url);
    expect(next.targets).toEqual(before.targets);
    expect(before.eventInput).toContain('/vi-VN/');
    expect(eventContext(next, result)).toBe('ready');
  });

  it.each(['', '18797'])('clears cross-event/legacy priorities even when performance IDs overlap: %s', previousId => {
    expect(selectionAfterInspection(draft({ projectId: previousId }), inspection()).targets).toEqual([]);
  });

  it('rejects a mismatched response, wrong canonical URL or empty title instead of marking it ready', () => {
    expect(() => selectionAfterInspection(draft(), inspection('18797'))).toThrow(/không khớp/);
    const wrongUrl = inspection(); wrongUrl.project.url = 'https://www.maiseat.com/en-US/shows/18797';
    expect(() => selectionAfterInspection(draft(), wrongUrl)).toThrow(/không khớp/);
    const missingTitle = inspection(); missingTitle.project.title = '   ';
    expect(() => selectionAfterInspection(draft(), missingTitle)).toThrow(/không khớp/);
  });

  it('shows only actionable next-step blockers after metadata is ready', () => {
    expect(visibleSetupBlocker('ready', 'Chưa chọn hạng vé.', false, false)).toBe('Chưa chọn hạng vé.');
    expect(visibleSetupBlocker('ready', 'Thiếu thông tin nhận vé.', false, false)).toBe('Thiếu thông tin nhận vé.');
    expect(visibleSetupBlocker('ready', '', false, false)).toBe('');
    expect(visibleSetupBlocker('ready', 'Chưa chọn hạng vé.', true, false)).toBe('');
    expect(visibleSetupBlocker('ready', 'Chưa chọn hạng vé.', false, true)).toBe('');
  });
});

describe('memory-only event restoration, no browser or network', () => {
  it('restores matching metadata after panel state is recreated without another API call', () => {
    const cache = new InspectionCache(); cache.remember(inspection());
    const saved = draft(), restored = cache.read(saved.projectId);
    expect(restored?.project.title).toBe('Synthetic event 18796');
    const next = selectionAfterInspection(saved, restored!);
    expect(eventContext(next, restored)).toBe('ready');
    expect(restored?.performs).toHaveLength(1);
    expect(next.targets).toEqual(saved.targets);
  });

  it('is empty on a new host and returns metadata only for the requested event', () => {
    const cache = new InspectionCache();
    expect(cache.read('18796')).toBeNull();
    cache.remember(inspection());
    expect(cache.read('18797')).toBeNull();
    cache.remember(inspection('18797'));
    expect(cache.read('18796')).toBeNull();
    expect(cache.read('18797')?.project.id).toBe('18797');
  });

  it('invalidates the event before reloading so a failed reload cannot revive the previous result', () => {
    const cache = new InspectionCache(); cache.remember(inspection());
    cache.invalidate('18797'); expect(cache.read('18796')).not.toBeNull();
    cache.invalidate('18796'); expect(cache.read('18796')).toBeNull();
  });

  it('keeps defensive copies rather than shared mutable panel state', () => {
    const cache = new InspectionCache(), data = inspection(); cache.remember(data);
    data.project.title = 'Changed outside cache';
    const read = cache.read('18796')!; read.project.title = 'Changed returned copy'; read.performs.length = 0;
    expect(cache.read('18796')?.project.title).toBe('Synthetic event 18796');
    expect(cache.read('18796')?.performs).toHaveLength(1);
  });

  it('exposes read-only inspection lookup, never UI-supplied event cache writes', () => {
    expect(uiMessageSchema.safeParse({ type: 'READ_EVENT', projectId: '18796' }).success).toBe(true);
    expect(uiMessageSchema.safeParse({ type: 'READ_EVENT', projectId: 'invalid' }).success).toBe(false);
    expect(uiMessageSchema.safeParse({ type: 'SAVE_EVENT', inspection: inspection() }).success).toBe(false);
  });
});
