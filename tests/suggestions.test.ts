/** Suggested author, format and tags for a record being added. */
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '@api/app';
import { db } from '@db/index';
import { links } from '@db/schema';
import { hostOf, suggestLinks, type FindSimilar } from '@db/queries/suggestions';
import { createRecord } from './helpers';

const link = (
  sourceId: number,
  predicate: 'created_by' | 'has_format' | 'tagged_with' | 'about',
  targetId: number,
) => db.insert(links).values({ sourceId, targetId, predicate });

describe('hostOf', () => {
  it('drops www and treats twitter.com as x.com', () => {
    expect(hostOf('https://www.Example.com/a?b')).toBe('example.com');
    expect(hostOf('https://twitter.com/x/status/1')).toBe('x.com');
    expect(hostOf('not a url')).toBeNull();
    expect(hostOf('mailto:a@b.c')).toBeNull();
  });
});

describe('suggestLinks', () => {
  it('suggests the site’s author and format, and tags from neighbours, names and the site', async () => {
    const person = await createRecord({
      type: 'entity',
      title: 'Suggest Person',
      url: 'https://suggest-site.test/',
    });
    const essay = await createRecord({ type: 'concept', title: 'Suggest essay' });
    const gardens = await createRecord({ type: 'concept', title: 'Suggest gardens' });
    const named = await createRecord({ type: 'concept', title: 'Suggest named' });
    const unrelated = await createRecord({ type: 'concept', title: 'Suggest unrelated' });
    const old = await createRecord({ title: 'Old post', url: 'https://suggest-site.test/old' });
    const near = await createRecord({ title: 'Near post', url: 'https://elsewhere.test/near' });
    await link(old.id, 'created_by', person.id);
    await link(old.id, 'has_format', essay.id);
    await link(near.id, 'tagged_with', gardens.id);
    await link(near.id, 'tagged_with', unrelated.id);

    const findSimilar: FindSimilar = async () => [{ id: near.id, score: 0.8 }];
    const result = await suggestLinks(
      { url: 'https://www.suggest-site.test/new', title: 'Thoughts on suggest named things' },
      findSimilar,
    );
    expect(result.author?.id).toBe(person.id);
    expect(result.format?.id).toBe(essay.id);
    const tags = result.tags.map((t) => t.id);
    expect(tags).toEqual(expect.arrayContaining([gardens.id, named.id]));
    expect(tags).not.toContain(essay.id);
  });

  it('leaves the record being held out out of its own suggestions', async () => {
    const concept = await createRecord({ type: 'concept', title: 'Holdout concept' });
    const record = await createRecord({ title: 'Holdout', url: 'https://holdout.test/a' });
    await link(record.id, 'tagged_with', concept.id);
    const findSimilar: FindSimilar = async () => [{ id: record.id, score: 0.9 }];
    const result = await suggestLinks(
      { url: record.url, title: 'Something', excludeId: record.id },
      findSimilar,
    );
    expect(result.tags.map((t) => t.id)).not.toContain(concept.id);
  });

  it('still suggests from names when similar records can’t be found', async () => {
    const concept = await createRecord({ type: 'concept', title: 'Fallback topic' });
    const result = await suggestLinks({ title: 'A fallback topic essay' }, async () => {
      throw new Error('no key');
    });
    expect(result.tags.map((t) => t.id)).toContain(concept.id);
  });

  it('suggests nothing from nothing', async () => {
    expect(await suggestLinks({}, async () => [])).toEqual({
      author: null,
      format: null,
      tags: [],
    });
  });
});

describe('POST /suggestions', () => {
  it('returns suggestions and the concepts to choose from', async () => {
    const res = await request(app).post('/suggestions').send({ title: 'Anything' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ author: null, format: null });
    expect(Array.isArray(res.body.formats)).toBe(true);
    expect(Array.isArray(res.body.concepts)).toBe(true);
  });

  it('rejects input that isn’t text', async () => {
    const res = await request(app).post('/suggestions').send({ url: 5 });
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});
