import { db } from '@db/index';
import { type RecordSelect } from '@db/schema';
import {
  findSimilarRecordsByEmbedding,
  similarityReason,
  similarityToRecords,
} from '@integrations/embeddings';
import type { PredicateSlug } from '@shared/types';
import type { APIResponse } from '@shared/types/api';

export interface SimilarRecord {
  record: RecordSelect;
  score: number;
  reasons: string[];
}

export interface SimilarRecordsInput {
  recordId: RecordSelect['id'];
  limit?: number;
  minScore?: number;
  /** No-op, retained for API back-compat. */
  includeContent?: boolean;
}

/** Collect the ids of every record directly linked to `recordId`, in either direction. */
const linkedRecordIds = async (recordId: RecordSelect['id']): Promise<Set<number>> => {
  const rows = await db.query.links.findMany({
    columns: { sourceId: true, targetId: true },
    where: {
      OR: [{ sourceId: recordId }, { targetId: recordId }],
    },
  });

  const ids = new Set<number>();
  for (const row of rows) {
    ids.add(row.sourceId === recordId ? row.targetId : row.sourceId);
  }
  return ids;
};

// Links that say what a record is about. Not has_format: two records both being
// articles doesn't make them alike.
const topicPredicates: PredicateSlug[] = ['tagged_with', 'about'];

/** The concepts each other record shares with `recordId`: record id -> concept names. */
const sharedConcepts = async (recordId: RecordSelect['id']): Promise<Map<number, string[]>> => {
  const own = await db.query.links.findMany({
    columns: { targetId: true },
    where: { sourceId: recordId, predicate: { in: topicPredicates }, target: { type: 'concept' } },
  });
  if (own.length === 0) return new Map();

  const rows = await db.query.links.findMany({
    columns: { sourceId: true },
    where: {
      targetId: { in: own.map((link) => link.targetId) },
      predicate: { in: topicPredicates },
    },
    with: { target: { columns: { title: true, slug: true } } },
  });

  const shared = new Map<number, Set<string>>();
  for (const { sourceId, target } of rows) {
    if (sourceId === recordId || !target) continue;
    const names = shared.get(sourceId) ?? new Set();
    shared.set(sourceId, names.add(target.title ?? target.slug));
  }
  return new Map([...shared].map(([id, names]) => [id, [...names]]));
};

/**
 * Find records similar to a given record: those sharing the most concepts with
 * it first, then by cosine similarity over their sqlite-vec embeddings. Records
 * already linked to the source are excluded so the list surfaces only net-new
 * suggestions. Records sharing no concept need `minScore` and a stored embedding
 * on both sides (run `pnpm embed` to backfill).
 */
export const findSimilarRecords = async (input: SimilarRecordsInput): Promise<SimilarRecord[]> => {
  const { recordId, limit = 10, minScore = 0.1 } = input;
  const excludeIds = await linkedRecordIds(recordId);
  const [nearest, shared] = await Promise.all([
    findSimilarRecordsByEmbedding({ recordId, limit, minScore, excludeIds }),
    sharedConcepts(recordId),
  ]);

  const sharingIds = [...shared.keys()].filter((id) => !excludeIds.has(id));
  const scores = similarityToRecords(recordId, sharingIds);
  for (const { record, score } of nearest) scores.set(record.id, score);

  const sharedCount = (id: number) => shared.get(id)?.length ?? 0;
  const ranked = [...new Set([...sharingIds, ...nearest.map(({ record }) => record.id)])]
    .sort((a, b) => sharedCount(b) - sharedCount(a) || (scores.get(b) ?? 0) - (scores.get(a) ?? 0))
    .slice(0, limit);

  const rows = await db.query.records.findMany({ where: { id: { in: ranked } } });
  const byId = new Map(rows.map((record) => [record.id, record]));

  return ranked.flatMap((id) => {
    const record = byId.get(id);
    if (!record) return [];
    const names = shared.get(id);
    const score = scores.get(id);
    return {
      record,
      score: score ?? 0,
      reasons: [
        ...(names ? [`Also about ${names.join(', ')}`] : []),
        ...(score !== undefined ? [similarityReason(score)] : []),
      ],
    };
  });
};

export type SimilarRecordsAPIResponse = APIResponse<typeof findSimilarRecords>;
