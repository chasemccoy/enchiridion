/** The short link-type lists: which types fit, how they read from each side, and what gets saved. */
import { describe, expect, it } from 'vitest';
import { existingLinkChoices, newLinkChoices } from '@app/utils/linkChoices';
import { upsertLink } from '@db/queries/links';
import { getInverse, recordTypeEnum } from '@shared/types';
import { createRecord } from './helpers';

const labels = (choices: Array<{ label: string }>) => choices.map((c) => c.label);

describe('newLinkChoices', () => {
  it('fits the list to the record picked', () => {
    const article = { type: 'artifact' as const };
    expect(labels(newLinkChoices(article, 'concept'))).toEqual([
      'Tagged with',
      'About',
      'Has format',
      'Related to',
    ]);
    expect(labels(newLinkChoices(article, 'entity'))).toEqual([
      'Created by',
      'References',
      'About',
      'Related to',
    ]);
    expect(labels(newLinkChoices(article, 'artifact'))).toEqual([
      'Related to',
      'References',
      'About',
    ]);
  });

  it('flips the wording on a concept and a person', () => {
    expect(
      newLinkChoices({ type: 'concept', title: 'the web' }, 'artifact').map((c) => [
        c.label,
        c.hint,
      ]),
    ).toEqual([
      ['Tagged with this', 'The web comes up'],
      ['About this', 'The web is the main subject'],
      ['Has this format', 'It’s this kind of thing'],
      ['Related to', 'A connection you noticed'],
    ]);
    expect(labels(newLinkChoices({ type: 'entity' }, 'artifact'))).toEqual([
      'Created by them',
      'References them',
      'About them',
      'Related to',
    ]);
  });

  it('offers the same types from either end of a link between different kinds', () => {
    for (const a of recordTypeEnum) {
      for (const b of recordTypeEnum) {
        if (a === b) continue;
        const forward = newLinkChoices({ type: a }, b).map((c) => c.predicate);
        const back = newLinkChoices({ type: b }, a).map((c) => getInverse(c.predicate).slug);
        expect(back).toEqual(forward);
      }
    }
  });

  it('saves a choice made on the concept as the article’s link', async () => {
    const concept = await createRecord({ type: 'concept', title: 'Link choices concept' });
    const article = await createRecord({ type: 'artifact', title: 'Link choices article' });
    const about = newLinkChoices(concept, 'artifact').find((c) => c.label === 'About this')!;
    const row = await upsertLink({
      sourceId: concept.id,
      targetId: article.id,
      predicate: about.predicate,
    });
    expect(row).toMatchObject({ sourceId: article.id, targetId: concept.id, predicate: 'about' });
  });
});

describe('existingLinkChoices', () => {
  it('words an incoming link from the page it’s on, and keeps the stored direction', () => {
    const { choices, current } = existingLinkChoices(
      { predicate: 'tagged_with', direction: 'incoming' },
      'concept',
      'artifact',
    );
    expect(labels(choices)).toEqual([
      'Tagged with this',
      'About this',
      'Has this format',
      'Related to',
    ]);
    expect(choices.map((c) => c.predicate)).toEqual([
      'tagged_with',
      'about',
      'has_format',
      'related_to',
    ]);
    expect(current.label).toBe('Tagged with this');
  });

  it('keeps a type the list leaves out', () => {
    const { choices, current } = existingLinkChoices(
      { predicate: 'via', direction: 'outgoing' },
      'artifact',
      'entity',
    );
    expect(current).toEqual({ predicate: 'via', label: 'Via' });
    expect(choices[0]).toEqual(current);
    expect(choices).toHaveLength(5);
  });

  it('doesn’t turn a highlight into another kind of link', () => {
    const { choices } = existingLinkChoices(
      { predicate: 'contained_by', direction: 'incoming' },
      'artifact',
      'artifact',
    );
    expect(labels(choices)).toEqual(['Contains']);
  });
});
