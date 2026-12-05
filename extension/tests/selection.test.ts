import { describe, expect, it } from 'vitest';
import { appendTargets, moveTarget, numericPrice, searchText, selectionIssue, targetIssue, targetKey } from '../lib/ui/ticket-selection';
import type { Perform, Price, Target } from '../lib/domain/types';
const perform: Perform = { id: '11', name: 'Synthetic performance', startsAt: 0, orderLimit: 2, reservedSeating: false };
const target: Target = { performId: '11', priceId: '21', label: 'Synthetic tier' };
const price: Price = { id: '21', performId: '11', name: 'Synthetic tier', amount: '100.00', currency: 'USD', available: false, status: 0 };
describe('CTicket-style selection, Maiseat domain', () => {
  it('keeps an unavailable/not-yet-open GA tier selectable', () => expect(targetIssue([perform], { '11': [price] }, target, 1)).toBeNull());
  it('rejects reserved seating', () => expect(targetIssue([{ ...perform, reservedSeating: true }], {}, target, 1)).toMatch(/chọn ghế/));
  it('rejects unpublished or exceeded limits', () => {
    expect(targetIssue([{ ...perform, orderLimit: null }], {}, target, 1)).not.toBeNull();
    expect(targetIssue([perform], {}, target, 3)).not.toBeNull();
  });
  it('flags missing performances and tiers without silently removing selection', () => {
    expect(targetIssue([], {}, target, 1)).not.toBeNull();
    expect(targetIssue([perform], { '11': [] }, target, 1)).not.toBeNull();
    expect(targetIssue([perform], {}, target, 1)).toBeNull();
  });
  it('preserves order and de-duplicates by performance plus tier', () => {
    const other = { ...target, performId: '12' };
    expect(appendTargets([target], [target, other])).toEqual([target, other]);
    expect(targetKey(target)).not.toBe(targetKey(other));
  });
  it('caps bulk selection at thirty', () => expect(appendTargets([], Array.from({ length: 40 }, (_, i) => ({ ...target, priceId: String(i + 1) })))).toHaveLength(30));
  it('moves without mutating input', () => {
    const other = { ...target, priceId: '22' }, before = [target, other];
    expect(moveTarget(before, 1, 0)).toEqual([other, target]);
    expect(before).toEqual([target, other]);
    expect(moveTarget(before, -1, 0)).toEqual(before);
  });
  it('rejects duplicate saved priorities', () => expect(selectionIssue([perform], {}, [target, target], 1)).not.toBeNull());
  it('normalizes Vietnamese search without altering source labels', () => expect(searchText('  ĐẶC BIỆT  ')).toBe('dac biet'));
  it('does not guess formatted amounts for numeric sorting', () => {
    expect(numericPrice(price)).toBe(100);
    expect(numericPrice({ ...price, amount: '1,000' })).toBeNull();
    expect(numericPrice()).toBeNull();
  });
});
