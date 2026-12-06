import type { LinkWithDirection } from '@app/composables/useRecordLinks';
import { capitalize } from '@shared/lib/formatting';

type LinksByPredicateName = Record<string, Array<LinkWithDirection>>;

export type LinkGroup = {
  key: string;
  label: string;
  links: Array<LinkWithDirection>;
  showCount: boolean;
};

// The names useRecordLinks gives incoming has_format and tagged_with links.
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
  const isAcronym = /^\p{Lu}{2}/u.test(name);
  return `${isAcronym ? name : name.charAt(0).toLowerCase() + name.slice(1)}s`;
}

function isFormat(links: LinksByPredicateName): boolean {
  return (links[FORMAT_OF]?.length ?? 0) > 0;
}

/**
 * The sections of a links list. A concept used as a format (pass its title) leads
 * with the records about it, then the records in that format: "About books", "Books".
 */
export function groupLinks(links: LinksByPredicateName, conceptTitle?: string | null): LinkGroup[] {
  const groups = Object.entries(links).map(([key, group]) => ({
    key,
    label: capitalize(key),
    links: group,
    showCount: group.length > 3,
  }));
  if (!conceptTitle?.trim() || !isFormat(links)) return groups;

  const plural = pluralConceptName(conceptTitle);
  const lead = [
    { key: TAG_OF, label: `About ${plural}` },
    { key: FORMAT_OF, label: capitalize(plural) },
  ].flatMap(({ key, label }) => {
    const group = links[key];
    return group?.length ? [{ key, label, links: group, showCount: true }] : [];
  });
  return [...lead, ...groups.filter(({ key }) => key !== TAG_OF && key !== FORMAT_OF)];
}

/**
 * A concept page's record total: one per row, except that on a format's page a
 * record linked as both its format and its tag counts once.
 */
export function countConceptRecords(links: LinksByPredicateName): number {
  const rows = Object.values(links).reduce((sum, group) => sum + group.length, 0);
  if (!isFormat(links)) return rows;
  const inFormat = new Set(links[FORMAT_OF]!.map(({ link }) => link.sourceId));
  const both = (links[TAG_OF] ?? []).filter(({ link }) => inFormat.has(link.sourceId));
  return rows - both.length;
}
