import type { ListRecordsAPIResponse } from '@db/queries/records';
import { isPredicateType, type PredicateSlug } from '@shared/types';

export type Highlight = { id: number; text: string };

/** True when a record has highlights: records it contains, or that quote it. */
export const hasHighlights = (record: {
  incomingLinks?: Array<{ predicate: PredicateSlug }>;
}): boolean =>
  record.incomingLinks?.some((link) => isPredicateType(link.predicate, 'containment')) ?? false;

/** Group child records under the record each came from, newest highlight first. */
export function highlightsByParent(children: ListRecordsAPIResponse): Map<number, Highlight[]> {
  const when = (record: ListRecordsAPIResponse[number]) =>
    record.contentCreatedAt ?? record.recordCreatedAt;
  const newestFirst = [...children].sort((a, b) => when(b).localeCompare(when(a)) || b.id - a.id);

  const byParent = new Map<number, Highlight[]>();
  for (const child of newestFirst) {
    const text = child.content?.trim() || child.summary?.trim() || child.title?.trim();
    if (!text) continue;
    const parentIds = new Set(
      child.outgoingLinks
        .filter((link) => isPredicateType(link.predicate, 'containment'))
        .flatMap((link) => (link.target ? [link.target.id] : [])),
    );
    for (const id of parentIds) {
      byParent.set(id, [...(byParent.get(id) ?? []), { id: child.id, text }]);
    }
  }
  return byParent;
}
