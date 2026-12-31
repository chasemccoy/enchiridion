/** Similar records rank by embedding, boosted by shared concepts. */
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
  it('boosts shared concepts, more for rarer ones, and ignores shared formats', async () => {
    const rare = await createRecord({ type: 'concept', title: 'Communal computing' });
    const broad = await createRecord({ type: 'concept', title: 'design' });
    const article = await createRecord({ type: 'concept', title: 'article' });
    const source = await createRecord();
    const sharesRare = await createRecord();
    const sharesBroad = await createRecord();
    const closer = await createRecord(); // shares only a format
    const unlike = await createRecord();
    const linked = await createRecord();

    embed(source.id, [1, 0]);
    embed(sharesRare.id, [1, 1]); // 71%
    embed(sharesBroad.id, [1, 1]);
    embed(closer.id, [1, 0.75]); // 80%
    embed(unlike.id, [0, 1]);

    await link(source.id, rare.id, 'tagged_with');
    await link(sharesRare.id, rare.id, 'about');
    for (const r of [source, sharesRare, sharesBroad, unlike, linked]) {
      await link(r.id, broad.id, 'tagged_with');
    }
    for (let i = 0; i < 40; i++) {
      await link((await createRecord()).id, broad.id, 'tagged_with');
    }
    await link(source.id, article.id, 'has_format');
    await link(closer.id, article.id, 'has_format');
    await link(source.id, linked.id, 'related_to');

    const results = await findSimilarRecords({ recordId: source.id, limit: 4 });
    expect(results.map((r) => r.record.id)).toEqual([
      sharesRare.id,
      closer.id,
      sharesBroad.id,
      expect.any(Number),
    ]);
    expect(results.map((r) => r.record.id)).not.toContain(linked.id);
    expect(results[0]!.reasons).toEqual([
      'Also about Communal computing, design',
      '71% similar by content',
    ]);
    expect(results[1]!.reasons).toEqual(['80% similar by content']);
  });

  it('still ranks by embedding alone when there are no concepts', async () => {
    const source = await createRecord();
    const near = await createRecord();
    embed(source.id, [0, 0, 0, 1]);
    embed(near.id, [0, 0, 0, 1, 0.1]);
    const results = await findSimilarRecords({ recordId: source.id, minScore: 0.5 });
    expect(results.map((r) => r.record.id)).toEqual([near.id]);
  });

  it('goes by shared concepts alone for a record with no embedding', async () => {
    const concept = await createRecord({ type: 'concept', title: 'Walking' });
    const source = await createRecord();
    const sharing = await createRecord();
    embed(sharing.id, [0, 0, 1]);
    await link(source.id, concept.id, 'tagged_with');
    await link(sharing.id, concept.id, 'tagged_with');

    const results = await findSimilarRecords({ recordId: source.id });
    expect(results.map((r) => [r.record.id, r.score, r.reasons])).toEqual([
      [sharing.id, 0, ['Also about Walking']],
    ]);
  });
});
