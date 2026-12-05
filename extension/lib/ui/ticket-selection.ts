import type { Perform, Price, Target } from '../domain/types';
export type Catalog = Record<string, Price[]>;
export const targetKey = (target: Target) => `${target.performId}:${target.priceId}`;
export const searchText = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
export function targetIssue(performs: Perform[], catalog: Catalog, target: Target, quantity: number): string | null {
  const perform = performs.find(p => p.id === target.performId);
  if (!perform) return 'Suất diễn không còn tồn tại. Chọn lại vé.';
  if (perform.reservedSeating) return 'Chưa hỗ trợ vé chọn ghế.';
  if (!perform.orderLimit || !Number.isInteger(perform.orderLimit) || perform.orderLimit < 1) return 'Maiseat chưa công bố giới hạn mua.';
  if (quantity > perform.orderLimit) return `Suất này tối đa ${perform.orderLimit} vé.`;
  if (catalog[target.performId] && !catalog[target.performId]!.some(p => p.id === target.priceId)) return 'Hạng vé không còn thuộc suất đã chọn.';
  // Availability is intentionally not a selection gate: sale may not have opened yet.
  return null;
}
export function selectionIssue(performs: Perform[], catalog: Catalog, targets: Target[], quantity: number): string | null {
  if (targets.length > 30) return 'Tối đa 30 lựa chọn.';
  if (new Set(targets.map(targetKey)).size !== targets.length) return 'Danh sách có lựa chọn trùng.';
  for (const target of targets) { const issue = targetIssue(performs, catalog, target, quantity); if (issue) return issue; }
  return null;
}
export function appendTargets(current: Target[], additions: Target[]): Target[] {
  const keys = new Set(current.map(targetKey));
  const next = [...current];
  for (const target of additions) if (!keys.has(targetKey(target)) && next.length < 30) { next.push(target); keys.add(targetKey(target)); }
  return next;
}
export function moveTarget(targets: Target[], from: number, to: number): Target[] {
  if (from < 0 || to < 0 || from >= targets.length || to >= targets.length || from === to) return targets;
  const next = [...targets], [target] = next.splice(from, 1);
  next.splice(to, 0, target!); return next;
}
export function targetInfo(target: Target, performs: Perform[], catalog: Catalog) {
  const perform = performs.find(p => p.id === target.performId);
  const price = catalog[target.performId]?.find(p => p.id === target.priceId);
  return { name: price?.name || target.label || `Hạng #${target.priceId}`, show: perform?.name || `Suất #${target.performId}`, price };
}
export function numericPrice(price?: Price): number | null {
  if (!price || !/^\d+(?:\.\d+)?$/.test(price.amount)) return null;
  const number = Number(price.amount); return Number.isFinite(number) ? number : null;
}
