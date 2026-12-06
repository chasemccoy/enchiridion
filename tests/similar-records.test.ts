/** Similar records rank by shared concepts, then by embedding. */
import { describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { db } from '@db/index';
import { links } from '@db/schema';
import { findSimilarRecords } from '@db/queries/similar-records';
import { EMBEDDING_DIMENSIONS, VEC_TABLE } from '@integrations/embeddings';
import type { PredicateSlug } from '@shared/types';
import { createRecord } from './helpers';

const embed = (id: number, values: number[]) => {
  const vector = new Float32Array(EMBEDDING_DIMENSIONS);
  vector.set(values);
  db.run(
    sql`INSERT INTO ${sql.identifier(VEC_TABLE)} (record_id, embedding)
        VALUES (${BigInt(id)}, ${Buffer.from(vector.buffer)})`,
  );
};
const link = (sourceId: number, targetId: number, predicate: PredicateSlug) =>
  db.insert(links).values({ sourceId, targetId, predicate });

describe('findSimilarRecords', () => {
  it('ranks by shared concepts, then similarity, ignoring shared formats', async () => {
    const web = await createRecord({ type: 'concept', title: 'The web' });
    const community = await createRecord({ type: 'concept', title: 'community' });
    const article = await createRecord({ type: 'concept', title: 'article' });
    const source = await createRecord();
    const closest = await createRecord(); // shares only a format
    const oneNear = await createRecord();
    const oneFar = await createRecord();
    const both = await createRecord(); // no embedding
    const linked = await createRecord();

    embed(source.id, [1, 0]);
    embed(closest.id, [1, 0.01]);
    embed(oneNear.id, [1, 0.5]);
    embed(oneFar.id, [0, 1]);

    for (const r of [source, oneNear, oneFar, both, linked]) {
      await link(r.id, community.id, 'tagged_with');
    }
    await link(source.id, web.id, 'tagged_with');
    await link(both.id, web.id, 'about');
    await link(source.id, article.id, 'has_format');
    await link(closest.id, article.id, 'has_format');
    await link(source.id, linked.id, 'related_to');

    const results = await findSimilarRecords({ recordId: source.id });
    expect(results.map((r) => r.record.id)).toEqual([both.id, oneNear.id, oneFar.id, closest.id]);
    expect(results[0]!.reasons).toHaveLength(1);
    expect(results[0]!.reasons[0]).toMatch(/^Also about .*community/);
    expect(results[1]!.reasons).toEqual(['Also about community', '89% similar by content']);
    expect(results[3]!.reasons).toEqual(['100% similar by content']);

    const top = await findSimilarRecords({ recordId: source.id, limit: 1 });
    expect(top.map((r) => r.record.id)).toEqual([both.id]);
  });

  it('still ranks by embedding alone when there are no concepts', async () => {
    const source = await createRecord();
    const near = await createRecord();
    embed(source.id, [0, 0, 0, 1]);
    embed(near.id, [0, 0, 0, 1, 0.1]);
    const results = await findSimilarRecords({ recordId: source.id, minScore: 0.5 });
    expect(results.map((r) => r.record.id)).toEqual([near.id]);
  });
});
