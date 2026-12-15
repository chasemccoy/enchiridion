import type { LinkWithDirection } from '@app/composables/useRecordLinks';
import { capitalize } from '@shared/lib/formatting';

type LinksByPredicateName = Record<string, Array<LinkWithDirection>>;

export type LinkGroup = {
  key: string;
  label: string;
  links: Array<LinkWithDirection>;
  showCount: boolean;
};

// The names useRecordLinks gives incoming about, has_format and tagged_with links.
const SUBJECT_OF = 'subject of';
const FORMAT_OF = 'format of';
const TAG_OF = 'tag of';

/** Plurals that aren't the name plus "s", keyed by the lowercased name. */
const IRREGULAR_PLURALS: Record<string, string> = {
  hypermedia: 'hypermedia',
  media: 'media',
  music: 'music',
  research: 'research',
  'science fiction': 'science fiction',
  series: 'series',
  software: 'software',
  story: 'stories',
  writing: 'writing',
};

/** A concept's name as a plural, cased for mid-sentence: "Book" → "books", "PDF" → "PDFs". */
export function pluralConceptName(title: string): string {
  const name = title.trim();
  const irregular = IRREGULAR_PLURALS[name.toLowerCase()];
  if (irregular) return irregular;
  return `${conceptNameInSentence(name)}s`;
}

/** A concept's name cased for mid-sentence: "Communal computing" → "communal computing", "PDF" stays. */
export function conceptNameInSentence(title: string): string {
  const name = title.trim();
  return /^\p{Lu}{2}/u.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1);
}

function isFormat(links: LinksByPredicateName): boolean {
  return (links[FORMAT_OF]?.length ?? 0) > 0;
}

/**
 * The sections of a concept page, given the concept's title: the records about it first, then (for
 * a format) the records in that format, then the ones it's a tag on, then everything else.
 * "About books", "Books", "Where books come up". Without a title the groups keep their link names.
 */
export function groupLinks(links: LinksByPredicateName, conceptTitle?: string | null): LinkGroup[] {
  const groups = Object.entries(links).map(([key, group]) => ({
    key,
    label: capitalize(key),
    links: group,
    showCount: group.length > 3,
  }));
  if (!conceptTitle?.trim()) return groups;

  // A format reads as a plural ("books"), anything else by its name ("communal computing").
  const format = isFormat(links);
  const name = format ? pluralConceptName(conceptTitle) : conceptNameInSentence(conceptTitle);
  const leadLabels: Record<string, string> = {
    [SUBJECT_OF]: `About ${name}`,
    [FORMAT_OF]: capitalize(name),
    [TAG_OF]: `Where ${name} ${format ? 'come' : 'comes'} up`,
  };
  const lead = Object.entries(leadLabels).flatMap(([key, label]) => {
    const group = links[key];
    return group?.length ? [{ key, label, links: group, showCount: true }] : [];
  });
  return [...lead, ...groups.filter(({ key }) => !(key in leadLabels))];
}

/** A concept page's record total: each linked record once, however many ways it's linked. */
export function countConceptRecords(links: LinksByPredicateName): number {
  const ids = new Set<number>();
  for (const group of Object.values(links)) {
    for (const { link, direction } of group) {
      ids.add(direction === 'outgoing' ? link.targetId : link.sourceId);
    }
  }
  return ids.size;
}
