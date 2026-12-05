import { projectId } from '../domain/event';
import type { EventInspection } from '../domain/types';
import type { Draft } from '../settings';

export type EventContext = 'empty' | 'ready' | 'stale';

/** One readiness check shared by the title, ticket picker and purchase gate. A saved link alone is not loaded data. */
export function eventContext(draft: Pick<Draft, 'eventInput' | 'projectId'>, inspection: EventInspection | null): EventContext {
  if (!inspection) return 'empty';
  try {
    const id = projectId(draft.eventInput);
    return id === inspection.project.id && draft.projectId === id ? 'ready' : 'stale';
  } catch { return 'stale'; }
}

/** Accept only the requested event; never silently carry another event's ticket priorities across. */
export function selectionAfterInspection(draft: Draft, inspection: EventInspection): Draft {
  const id = projectId(draft.eventInput);
  if (inspection.project.id !== id || projectId(inspection.project.url) !== id || !inspection.project.title.trim()) throw new Error('Phản hồi sự kiện không khớp.');
  return { ...draft, eventInput: inspection.project.url, projectId: id, targets: draft.projectId === id ? draft.targets : [] };
}

/** A pre-load hint is not a warning. Stale/empty event controls stay disabled without repeating the input state in the footer. */
export function visibleSetupBlocker(context: EventContext, blocker: string, busy: boolean, hasError: boolean): string {
  return context === 'ready' && !busy && !hasError ? blocker : '';
}
