import { db } from '@db/index';
import { links, type LinkInsert, type LinkSelect } from '@db/schema';
import type { APIResponse } from '@shared/types/api';
import { scheduleEmbedRecord } from '@integrations/embeddings';
import { getPredicate, type PredicateSlug } from '@shared/types';
import { eq, sql } from 'drizzle-orm';

/** A record's embedding includes the titles it's linked to, so changing a link refreshes the records at both ends. */
const refreshLinkedRecords = ({
  sourceId,
  targetId,
}: Pick<LinkSelect, 'sourceId' | 'targetId'>) => {
  scheduleEmbedRecord(sourceId);
  scheduleEmbedRecord(targetId);
};

export const deleteLink = async (linkId: LinkSelect['id']) => {
  const deleted = await db.delete(links).where(eq(links.id, linkId)).returning();
  deleted.forEach(refreshLinkedRecords);
  return deleted;
};

export type DeleteLinkAPIResponse = APIResponse<typeof deleteLink>;

export const upsertLink = async (link: LinkInsert) => {
  /* 1 ─ look up predicate definition */
  const predicate = getPredicate(link.predicate);

  /* 2 ─ compute canonical direction */
  let { sourceId, targetId, predicate: predicateSlug } = link;

  if (!predicate.canonical) {
    const inverse = getPredicate(predicate.inverseSlug as PredicateSlug);

    if (!inverse.canonical) {
      throw new Error('Non-canonical predicate is not reversible');
    }

    sourceId = link.targetId;
    targetId = link.sourceId;
    predicateSlug = inverse.slug as typeof predicateSlug;
  }

  if (sourceId === targetId) {
    throw new Error('sourceId and targetId cannot be identical');
  }

  /* 3 ─ build write payload with only safe fields */
  const linkData = {
    sourceId,
    targetId,
    predicate: predicateSlug,
    notes: link.notes ?? null,
  } satisfies Partial<LinkInsert>;

  let row: LinkSelect | undefined;

  if (link.id) {
    /* UPDATE --------------------------------------------------- */
    const previous = await db.query.links.findFirst({ where: { id: link.id } });
    [row] = await db
      .update(links)
      .set({ ...linkData, recordUpdatedAt: sql`(CURRENT_TIMESTAMP)` })
      .where(eq(links.id, link.id))
      .returning();

    if (!row) {
      throw new Error('Link not found for update');
    }
    if (previous) refreshLinkedRecords(previous);
  } else {
    /* INSERT … ON CONFLICT ------------------------------------ */
    [row] = await db
      .insert(links)
      .values(linkData)
      .onConflictDoUpdate({
        target: [links.sourceId, links.targetId, links.predicate],
        set: { ...linkData, recordUpdatedAt: sql`CURRENT_TIMESTAMP` },
      })
      .returning();

    if (!row) {
      throw new Error('Failed to insert or update link');
    }
  }

  if (!row) {
    // This case should theoretically be unreachable due to checks above,
    // but included for exhaustive handling.
    throw new Error('Failed to obtain result from upsert operation');
  }

  refreshLinkedRecords(row);
  return row;
};

export type UpsertLinkAPIResponse = APIResponse<typeof upsertLink>;
