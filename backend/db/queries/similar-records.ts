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

// What sharing a concept adds to content similarity (0-1). The rarer the concept,
// the more it says: about 0.17 for one of 4 records, 0.08 for 10, 0.03 for 35.
const conceptBoost = (size: number) => 0.5 / size ** 0.8;

interface SharedConcepts {
  /** Rarest first. */
  names: string[];
  /** What sharing them adds to a record's similarity. */
  boost: number;
}

/** The concepts each other record shares with `recordId`, by record id. */
const sharedConcepts = async (
  recordId: RecordSelect['id'],
): Promise<Map<number, SharedConcepts>> => {
  const own = await db.query.links.findMany({
    columns: { targetId: true },
    where: { sourceId: recordId, predicate: { in: topicPredicates }, target: { type: 'concept' } },
  });
  if (own.length === 0) return new Map();

  const rows = await db.query.links.findMany({
    columns: { sourceId: true, targetId: true },
    where: {
      targetId: { in: own.map((link) => link.targetId) },
      predicate: { in: topicPredicates },
    },
    with: { target: { columns: { title: true, slug: true } } },
  });

  const concepts = new Map<number, { name: string; members: Set<number> }>();
  for (const { sourceId, targetId, target } of rows) {
    if (!target) continue;
    const concept = concepts.get(targetId) ?? {
      name: target.title ?? target.slug,
      members: new Set(),
    };
    concept.members.add(sourceId);
    concepts.set(targetId, concept);
  }

  const shared = new Map<number, SharedConcepts>();
  const rarestFirst = [...concepts.values()].sort((a, b) => a.members.size - b.members.size);
  for (const { name, members } of rarestFirst) {
    for (const id of members) {
      if (id === recordId) continue;
      const entry = shared.get(id) ?? { names: [], boost: 0 };
      entry.names.push(name);
      entry.boost += conceptBoost(members.size);
      shared.set(id, entry);
    }
  }
  return shared;
};

/**
 * Find records similar to a given record: by cosine similarity over their
 * sqlite-vec embeddings, plus a boost for each concept they share, larger for
 * rarer concepts. `score` is the cosine similarity alone. Records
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

  const rank = (id: number) => (scores.get(id) ?? 0) + (shared.get(id)?.boost ?? 0);
  const ranked = [...new Set([...sharingIds, ...nearest.map(({ record }) => record.id)])]
    .sort((a, b) => rank(b) - rank(a))
    .slice(0, limit);

  const rows = await db.query.records.findMany({ where: { id: { in: ranked } } });
  const byId = new Map(rows.map((record) => [record.id, record]));

  return ranked.flatMap((id) => {
    const record = byId.get(id);
    if (!record) return [];
    const names = shared.get(id)?.names;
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
