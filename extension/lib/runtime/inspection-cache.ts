import type { EventInspection } from '../domain/types';

/** Last successful public event metadata, memory-only. Never prices, credentials or a purchase checkpoint. */
export class InspectionCache {
  private latest: EventInspection | null = null;
  remember(inspection: EventInspection) { this.latest = structuredClone(inspection); }
  read(projectId: string): EventInspection | null {
    return this.latest?.project.id === projectId ? structuredClone(this.latest) : null;
  }
  invalidate(projectId: string) {
    if (this.latest?.project.id === projectId) this.latest = null;
  }
}
