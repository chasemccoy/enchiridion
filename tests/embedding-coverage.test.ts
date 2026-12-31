/**
 * Every way of adding a record or changing its links leaves its embedding up to date. A Readwise sync and the `ench`
 * commands must finish that before they return, since their processes exit straight afterwards; the API's link routes
 * leave it to the debounced refresh. The OpenAI
 * client is replaced by a slow stand-in and the Readwise API is stubbed out, so nothing touches the network.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { sql } from 'drizzle-orm';
import { app } from '@api/app';
import { db } from '@db/index';
import { integrationRuns, readwiseDocuments } from '@db/schema';
import { EMBEDDING_DIMENSIONS, flushScheduledEmbeds, VEC_TABLE } from '@integrations/embeddings';
import { syncReadwiseData } from '@integrations/readwise/sync';
import * as cliLinks from '../backend/cli/ench/commands/links';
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
    const format = await createRecord({ type: 'concept', slug: 'article', title: 'article' });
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
    expect(embedded.findLast((text) => text.startsWith(format.title!))).toContain(
      'Format: On long walks',
    );
  });

  it('embeds before `ench records create` and `update` return', async () => {
    const result = await create([JSON.stringify({ slug: 'cli-made', title: 'CLI made' })], {});
    const { id } = (result as { data: { id: number } }).data;
    expect(hasEmbedding(id)).toBe(true);

    await update([String(id), JSON.stringify({ title: 'CLI changed' })], {});
    expect(embedded.at(-1)).toContain('CLI changed');
  });

  it('refreshes both ends of a link the API adds, moves or removes, once per burst', async () => {
    const [essay, walking, thinking] = [
      await createRecord({ title: 'Essay' }),
      await createRecord({ type: 'concept', title: 'Walking' }),
      await createRecord({ type: 'concept', title: 'Thinking' }),
    ];
    await flushScheduledEmbeds();
    const settle = async () => {
      embedded.length = 0;
      await flushScheduledEmbeds();
      return [...embedded];
    };
    const put = (body: object) => request(app).put('/link').send(body).expect(200);
    const link = { sourceId: essay.id, predicate: 'tagged_with' };

    const { body: first } = await put({ ...link, targetId: walking.id });
    await put({ ...link, targetId: thinking.id });
    const added = await settle();
    expect(added).toHaveLength(3);
    expect(added.find((text) => text.startsWith('Essay'))).toContain('Tags: Thinking, Walking');
    expect(added.find((text) => text.startsWith('Walking'))).toContain('Tags: Essay');

    // Moved to another record: the one it left is refreshed too.
    const poem = await createRecord({ type: 'concept', title: 'Poem' });
    await put({ ...link, id: first.id, targetId: poem.id });
    const moved = await settle();
    expect(moved.find((text) => text.startsWith('Walking'))).not.toContain('Essay');
    expect(moved.find((text) => text.startsWith('Essay'))).toContain('Tags: Poem, Thinking');

    await request(app).delete(`/link/${first.id}`).expect(200);
    const removed = await settle();
    expect(removed.find((text) => text.startsWith('Essay'))).toContain('Tags: Thinking');
    expect(removed.find((text) => text.startsWith('Poem'))).not.toContain('Essay');
  });

  it('refreshes both ends before `ench links create` and `delete` return', async () => {
    const source = await createRecord({ title: 'Letter' });
    const target = await createRecord({ type: 'concept', title: 'Post' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    embedded.length = 0;

    const json = { sourceId: source.id, targetId: target.id, predicate: 'tagged_with' };
    const result = await cliLinks.create([JSON.stringify(json)], {});
    expect(embedded.find((text) => text.startsWith('Letter'))).toContain('Tags: Post');
    expect(embedded.find((text) => text.startsWith('Post'))).toContain('Tags: Letter');

    embedded.length = 0;
    await cliLinks.delete([String((result as { data: { id: number } }).data.id)], {});
    expect(embedded).toHaveLength(2);
    expect(embedded.find((text) => text.startsWith('Letter'))).not.toContain('Tags');
  });
});
