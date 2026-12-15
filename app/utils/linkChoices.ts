import { capitalize } from '@shared/lib/formatting';
import {
  getInverse,
  getPredicateSafe,
  isPredicateType,
  type PredicateSlug,
  type RecordType,
} from '@shared/types';

export type LinkDirection = 'incoming' | 'outgoing';

export type LinkChoice = {
  /** Read from the page being viewed: an article is `tagged_with` a concept, a concept is a `tag_of` an article. */
  predicate: PredicateSlug;
  label: string;
};

export type LinkChoiceWithHint = LinkChoice & { hint: string };

/**
 * The link types worth offering from one kind of record to another, likeliest first.
 * Types left out still work wherever they're already used.
 */
const CHOICES: Record<RecordType, Record<RecordType, PredicateSlug[]>> = {
  artifact: {
    concept: ['tagged_with', 'about', 'has_format', 'related_to'],
    entity: ['created_by', 'references', 'about', 'related_to'],
    artifact: ['related_to', 'references', 'about'],
  },
  concept: {
    artifact: ['tag_of', 'subject_of', 'format_of', 'related_to'],
    entity: ['tag_of', 'subject_of', 'related_to'],
    concept: ['related_to', 'tagged_with'],
  },
  entity: {
    artifact: ['creator_of', 'referenced_by', 'subject_of', 'related_to'],
    concept: ['tagged_with', 'about', 'related_to'],
    entity: ['related_to', 'created_by'],
  },
};

// A reversed link is worded to describe the other record, the way it reads on that record's own
// page: "Tagged with this", not "Tag of".
const REVERSED: Partial<Record<PredicateSlug, (pronoun: string) => string>> = {
  tag_of: (it) => `Tagged with ${it}`,
  subject_of: (it) => `About ${it}`,
  format_of: (it) => `Has ${it === 'this' ? 'this' : 'their'} format`,
  creator_of: (it) => `Created by ${it}`,
  referenced_by: (it) => `References ${it}`,
};

function labelFor(predicate: PredicateSlug, viewedType: RecordType): string {
  const reversed = REVERSED[predicate];
  if (reversed) return reversed(viewedType === 'entity' ? 'them' : 'this');
  return capitalize(getPredicateSafe(predicate)?.name ?? predicate);
}

function hintFor(
  predicate: PredicateSlug,
  viewed: { type: RecordType; title?: string | null },
  linkedType: RecordType,
): string {
  const name = viewed.title?.trim() ? capitalize(viewed.title.trim()) : 'This';
  switch (predicate) {
    case 'tagged_with':
      return 'It comes up';
    case 'tag_of':
      return `${name} comes up`;
    case 'about':
      if (linkedType === 'entity') return 'They’re the main subject';
      return linkedType === 'artifact' ? 'This is the main subject' : 'It’s the main subject';
    case 'subject_of':
      return viewed.type === 'entity' ? 'They’re the main subject' : `${name} is the main subject`;
    case 'has_format':
    case 'format_of':
      return 'It’s this kind of thing';
    case 'created_by':
    case 'creator_of':
      return 'They made it';
    case 'references':
      return `It mentions or quotes ${linkedType === 'entity' ? 'them' : 'this'}`;
    case 'referenced_by':
      return `It mentions or quotes ${viewed.type === 'entity' ? 'them' : 'this'}`;
    default:
      return 'A connection you noticed';
  }
}

/** What "Add link" offers once a record is picked. */
export function newLinkChoices(
  viewed: { type: RecordType; title?: string | null },
  linkedType: RecordType,
): LinkChoiceWithHint[] {
  return CHOICES[viewed.type][linkedType].map((predicate) => ({
    predicate,
    label: labelFor(predicate, viewed.type),
    hint: hintFor(predicate, viewed, linkedType),
  }));
}

/**
 * What the gear beside an existing link offers, and which of them it is now. `predicate` on each
 * choice is as stored on the link (source to target), so it can be saved straight onto that row.
 */
export function existingLinkChoices(
  link: { predicate: PredicateSlug; direction: LinkDirection },
  viewedType: RecordType,
  linkedType: RecordType,
): { choices: LinkChoice[]; current: LinkChoice } {
  const toChoice = (predicate: PredicateSlug): LinkChoice => ({
    predicate,
    label: labelFor(
      link.direction === 'incoming' && getPredicateSafe(predicate)
        ? (getInverse(predicate).slug as PredicateSlug)
        : predicate,
      viewedType,
    ),
  });
  const current = toChoice(link.predicate);

  // A highlight belongs to the page it came from. The list has no way back to that, so it can be
  // deleted but not turned into another kind of link.
  if (isPredicateType(link.predicate, 'containment')) return { choices: [current], current };

  const [source, target] =
    link.direction === 'incoming' ? [linkedType, viewedType] : [viewedType, linkedType];
  const choices = CHOICES[source][target].map(toChoice);
  const isListed = choices.some((choice) => choice.predicate === link.predicate);
  return { choices: isListed ? choices : [current, ...choices], current };
}
