/**
 * Every way of adding a record leaves it with an embedding by the time it returns: a Readwise sync and the `ench`
 * commands both run in processes that exit straight afterwards, so work left in the background is lost. The OpenAI
 * client is replaced by a slow stand-in and the Readwise API is stubbed out, so nothing touches the network.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sql } from 'drizzle-orm';
import { db } from '@db/index';
import { integrationRuns, readwiseDocuments } from '@db/schema';
import { EMBEDDING_DIMENSIONS, VEC_TABLE } from '@integrations/embeddings';
import { syncReadwiseData } from '@integrations/readwise/sync';
import { create, update } from '../backend/cli/ench/commands/records';
import { createRecord } from './helpers';

const embedded = vi.hoisted(() => [] as string[]);

vi.mock('@integrations/embeddings/client', () => ({
  isEmbeddingEnabled: () => true,
  embedTexts: async (texts: string[]) => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    embedded.push(...texts);
    return texts.map(() => new Array<number>(EMBEDDING_DIMENSIONS).fill(0.1));
  },
}));

const hasEmbedding = (recordId: number) =>
  db.get(
    sql`SELECT record_id FROM ${sql.identifier(VEC_TABLE)} WHERE record_id = ${BigInt(recordId)}`,
  ) !== undefined;

afterEach(() => {
  embedded.length = 0;
  vi.unstubAllGlobals();
});

describe('embedding coverage', () => {
  it('embeds the records a Readwise sync creates, once their links exist', async () => {
    await createRecord({ type: 'concept', slug: 'article', title: 'article' });
    const [run] = await db
      .insert(integrationRuns)
      .values({ integrationType: 'readwise', runStartTime: new Date().toISOString() })
      .returning({ id: integrationRuns.id });
    const now = '2026-09-01T00:00:00Z';
    const base = { savedAt: now, lastMovedAt: now, integrationRunId: run!.id };
    await db.insert(readwiseDocuments).values([
      {
        ...base,
        id: 'article',
        url: 'https://read.example.com/article',
        title: 'On long walks',
        category: 'article',
        location: 'archive',
      },
      {
        ...base,
        id: 'highlight',
        url: 'https://read.example.com/highlight',
        content: 'Walking is thinking.',
        category: 'highlight',
        parentId: 'article',
      },
    ]);
    vi.stubGlobal('fetch', async () =>
      Response.json({ count: 0, nextPageCursor: null, results: [] }),
    );

    await syncReadwiseData();

    const created = await db.query.records.findMany({ where: { source: 'readwise' } });
    expect(created).toHaveLength(2);
    expect(created.filter((record) => !hasEmbedding(record.id))).toEqual([]);
    expect(embedded.find((text) => text.startsWith('On long walks'))).toContain('Format: article');
  });

  it('embeds before `ench records create` and `update` return', async () => {
    const result = await create([JSON.stringify({ slug: 'cli-made', title: 'CLI made' })], {});
    const { id } = (result as { data: { id: number } }).data;
    expect(hasEmbedding(id)).toBe(true);

    await update([String(id), JSON.stringify({ title: 'CLI changed' })], {});
    expect(embedded.at(-1)).toContain('CLI changed');
  });
});
