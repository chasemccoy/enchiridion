/** Concept page sections: About, the format's own records, where it comes up, then the rest. */
import { describe, expect, it } from 'vitest';
import { countConceptRecords, groupLinks, pluralConceptName } from '@app/utils/conceptLinks';
import { getInverse } from '@shared/types';
import type { LinkWithDirection } from '@app/composables/useRecordLinks';

const CONCEPT = 1;
const incoming = (...sourceIds: number[]) =>
  sourceIds.map(
    (sourceId) =>
      ({
        link: { id: sourceId, sourceId, targetId: CONCEPT },
        direction: 'incoming',
      }) as LinkWithDirection,
  );
const outgoing = (...targetIds: number[]) =>
  targetIds.map(
    (targetId) =>
      ({
        link: { id: targetId, sourceId: CONCEPT, targetId },
        direction: 'outgoing',
      }) as LinkWithDirection,
  );
const summary = (...args: Parameters<typeof groupLinks>) =>
  groupLinks(...args).map((g) => [g.label, g.links.length, g.showCount]);

// The group names come from the predicate vocabulary; a rename there must fail here.
const FORMAT_OF = getInverse('has_format').name;
const TAG_OF = getInverse('tagged_with').name;
const SUBJECT_OF = getInverse('about').name;

describe('groupLinks', () => {
  it('leads a format with About, its records, then where it comes up', () => {
    const links = {
      'related to': incoming(9),
      [TAG_OF]: incoming(3),
      [FORMAT_OF]: incoming(2, 3),
      [SUBJECT_OF]: incoming(4),
    };
    expect(summary(links, 'Book')).toEqual([
      ['About books', 1, true],
      ['Books', 2, true],
      ['Where books come up', 1, true],
      ['Related to', 1, false],
    ]);
  });

  it('keeps tagged records out of About', () => {
    expect(summary({ [FORMAT_OF]: incoming(2), [TAG_OF]: incoming(3) }, 'book')).toEqual([
      ['Books', 1, true],
      ['Where books come up', 1, true],
    ]);
  });

  it('names a concept that isn’t a format as it is', () => {
    const links = {
      'tagged with': outgoing(7),
      [TAG_OF]: incoming(2, 3, 4, 5),
      [SUBJECT_OF]: incoming(6),
    };
    expect(summary(links, 'Communal computing')).toEqual([
      ['About communal computing', 1, true],
      ['Where communal computing comes up', 4, true],
      ['Tagged with', 1, false],
    ]);
  });

  it('leaves lists without a concept title alone', () => {
    expect(summary({ [FORMAT_OF]: incoming(2) })).toEqual([['Format of', 1, false]]);
  });
});

describe('countConceptRecords', () => {
  it('counts a record linked more than one way once', () => {
    expect(
      countConceptRecords({
        [FORMAT_OF]: incoming(2, 3),
        [TAG_OF]: incoming(3, 4),
        [SUBJECT_OF]: incoming(4),
      }),
    ).toBe(3);
  });

  it('counts records on either end of a link', () => {
    expect(countConceptRecords({ 'tagged with': outgoing(2), [TAG_OF]: incoming(2, 3) })).toBe(2);
  });
});

describe('pluralConceptName', () => {
  it('cases and pluralizes names', () => {
    expect(pluralConceptName(' Book ')).toBe('books');
    expect(pluralConceptName('PDF')).toBe('PDFs');
    expect(pluralConceptName('Software')).toBe('software');
  });
});
