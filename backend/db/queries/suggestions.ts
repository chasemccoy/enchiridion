import { db } from '@db/index';
import { searchRecordsByEmbedding } from '@integrations/embeddings';
import type { PredicateSlug, RecordType } from '@shared/types';
import type { APIResponse } from '@shared/types/api';

/** What the add form knows about a record that doesn't exist yet. */
export interface SuggestLinksInput {
  url?: string | null;
  title?: string | null;
  /** Summary, content and notes, as one block. */
  text?: string | null;
  /** Leave this record out of everything (it's the one being added, or one held out in a test). */
  excludeId?: number;
}

/** Records nearest in meaning to some text, best first. Swappable so tests need no network. */
export type FindSimilar = (text: string) => Promise<Array<{ id: number; score: number }>>;

export interface SuggestedRecord {
  id: number;
  title: string | null;
  slug: string;
  type: RecordType;
}

const SUGGESTED: PredicateSlug[] = ['created_by', 'has_format', 'tagged_with', 'about'];

// A tag is offered once its score reaches this, and at most this many are.
const TAG_THRESHOLD = 0.2;
const MAX_TAGS = 5;
// Records closer in meaning than this count towards tags.
const MIN_SIMILARITY = 0.3;
const SIMILAR_LIMIT = 12;

const embeddingNeighbours: FindSimilar = async (text) =>
  (
    await searchRecordsByEmbedding({
      query: text,
      limit: SIMILAR_LIMIT + 1,
      minScore: MIN_SIMILARITY,
    })
  ).map(({ record, score }) => ({ id: record.id, score }));

/** "https://www.inkandswitch.com/local-first/" → "inkandswitch.com". Null for anything that isn't a web address. */
export function hostOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const { protocol, hostname } = new URL(url.trim());
    if (protocol !== 'http:' && protocol !== 'https:') return null;
    const host = hostname.toLowerCase().replace(/^www\./, '');
    return host === 'twitter.com' ? 'x.com' : host || null;
  } catch {
    return null;
  }
}

/** Whether an address is a site's front page ("https://val.town/"), not a page on it. */
function isHomePage(url: string | null | undefined): boolean {
  try {
    const { pathname, search } = new URL((url ?? '').trim());
    return (pathname === '/' || pathname === '') && !search;
  } catch {
    return false;
  }
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whether a concept's name appears in some text as a whole word or phrase, ignoring case. */
function mentions(text: string, name: string): boolean {
  const words = name.trim();
  if (words.length < 3) return false;
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(words)}($|[^\\p{L}\\p{N}])`, 'iu').test(
    text,
  );
}

function mostCommon(ids: number[]): { id: number; count: number } | null {
  const counts = new Map<number, number>();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  let best: { id: number; count: number } | null = null;
  for (const [id, count] of counts) if (!best || count > best.count) best = { id, count };
  return best;
}

/**
 * The author, format and tags a new record probably has, from the records already in the library:
 * - **Author:** a person whose own address is on the same site, or else whoever made most of what's
 *   been saved from it (when that's at least half).
 * - **Format:** the format most saved from the same site, or else the one most used for addresses
 *   like it (a front page or a page on a site).
 * - **Tags:** the topics of the records nearest in meaning, plus any concept named in the title or
 *   text, plus topics common on the same site.
 */
export async function suggestLinks(
  input: SuggestLinksInput,
  findSimilar: FindSimilar = embeddingNeighbours,
) {
  const host = hostOf(input.url);
  const title = input.title?.trim() ?? '';
  const text = input.text?.trim() ?? '';

  const [records, links] = await Promise.all([
    db.query.records.findMany({
      columns: { id: true, title: true, slug: true, type: true, url: true },
    }),
    db.query.links.findMany({
      columns: { sourceId: true, targetId: true, predicate: true },
      where: { predicate: { in: SUGGESTED } },
    }),
  ]);
  const byId = new Map(records.map((record) => [record.id, record]));
  const usable = links.filter(
    (link) => link.sourceId !== input.excludeId && link.targetId !== input.excludeId,
  );
  const outgoing = (id: number, predicates: PredicateSlug[]) =>
    usable
      .filter((link) => link.sourceId === id && predicates.includes(link.predicate))
      .map((link) => link.targetId);
  const asSuggestion = (id: number | undefined): SuggestedRecord | null => {
    const record = id === undefined ? undefined : byId.get(id);
    return record
      ? { id: record.id, title: record.title, slug: record.slug, type: record.type }
      : null;
  };

  const sameSite = host
    ? records.filter(
        (r) => r.type === 'artifact' && r.id !== input.excludeId && hostOf(r.url) === host,
      )
    : [];

  // Author.
  let author: SuggestedRecord | null = null;
  if (host) {
    const person = records.find(
      (r) => r.type === 'entity' && r.id !== input.excludeId && hostOf(r.url) === host,
    );
    const usual = mostCommon(sameSite.flatMap((r) => outgoing(r.id, ['created_by'])));
    author =
      asSuggestion(person?.id) ??
      (usual && usual.count * 2 >= sameSite.length ? asSuggestion(usual.id) : null);
  }

  // Format.
  let format: SuggestedRecord | null = null;
  if (host) {
    const onSite = mostCommon(sameSite.flatMap((r) => outgoing(r.id, ['has_format'])));
    // A site not saved from before gets the format most used for addresses like it: a front page
    // is usually a website, anything else an article.
    const home = isHomePage(input.url);
    const urlOf = new Map(records.map((r) => [r.id, r.url]));
    const overall = mostCommon(
      usable
        .filter((l) => l.predicate === 'has_format' && hostOf(urlOf.get(l.sourceId)))
        .filter((l) => isHomePage(urlOf.get(l.sourceId)) === home)
        .map((l) => l.targetId),
    );
    format = asSuggestion(onSite?.id ?? overall?.id);
  }

  // Tags.
  const scores = new Map<number, number>();
  const add = (id: number, score: number) => scores.set(id, (scores.get(id) ?? 0) + score);
  const query = [title, text].filter(Boolean).join('\n\n');
  if (query) {
    // Without the embedding service (no key, or it's down) the other signals still count.
    const similar = await findSimilar(query).catch((error: unknown) => {
      // eslint-disable-next-line no-console
      console.warn(`[suggestions] similar records unavailable: ${String(error).slice(0, 200)}`);
      return [];
    });
    const neighbours = similar.filter((n) => n.id !== input.excludeId).slice(0, SIMILAR_LIMIT);
    const total = neighbours.reduce((sum, n) => sum + n.score, 0);
    for (const { id, score } of neighbours) {
      for (const topic of new Set(outgoing(id, ['tagged_with', 'about'])))
        add(topic, score / total);
    }
  }
  for (const concept of records) {
    if (concept.type !== 'concept' || !concept.title || concept.id === input.excludeId) continue;
    if (title && mentions(title, concept.title)) add(concept.id, 0.5);
    else if (text && mentions(text, concept.title)) add(concept.id, 0.25);
  }
  if (sameSite.length > 0) {
    const siteTopics = sameSite.flatMap((r) => [
      ...new Set(outgoing(r.id, ['tagged_with', 'about'])),
    ]);
    for (const id of new Set(siteTopics)) {
      add(id, (0.4 * siteTopics.filter((topic) => topic === id).length) / sameSite.length);
    }
  }
  // A concept used mostly as a format ("blog") isn't offered as a tag.
  const uses = (id: number, predicate: PredicateSlug) =>
    usable.filter((link) => link.targetId === id && link.predicate === predicate).length;
  const isMostlyFormat = (id: number) => uses(id, 'has_format') > uses(id, 'tagged_with');
  const tags = [...scores.entries()]
    .filter(([id]) => !isMostlyFormat(id))
    .filter(
      ([id, score]) =>
        score >= TAG_THRESHOLD && id !== format?.id && byId.get(id)?.type === 'concept',
    )
    .sort(([, a], [, b]) => b - a)
    .slice(0, MAX_TAGS)
    .flatMap(([id]) => asSuggestion(id) ?? []);

  return { author, format, tags };
}

/**
 * The concepts the add form offers: formats by how often they're used as one, and every concept
 * (for tags) by how often it's used as a tag.
 */
export async function conceptOptions() {
  const [concepts, links] = await Promise.all([
    db.query.records.findMany({
      columns: { id: true, title: true, slug: true, type: true },
      where: { type: 'concept' },
    }),
    db.query.links.findMany({
      columns: { targetId: true, predicate: true },
      where: { predicate: { in: ['has_format', 'tagged_with'] } },
    }),
  ]);
  const count = (predicate: PredicateSlug) => {
    const counts = new Map<number, number>();
    for (const link of links) {
      if (link.predicate === predicate)
        counts.set(link.targetId, (counts.get(link.targetId) ?? 0) + 1);
    }
    return counts;
  };
  const asFormat = count('has_format');
  const asTag = count('tagged_with');
  const byUse = (counts: Map<number, number>) => (a: SuggestedRecord, b: SuggestedRecord) =>
    (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) ||
    (a.title ?? '').localeCompare(b.title ?? '');
  return {
    formats: concepts.filter((c) => asFormat.has(c.id)).sort(byUse(asFormat)),
    concepts: [...concepts].sort(byUse(asTag)),
  };
}

/** Suggestions for a new record, with the lists to choose from. */
export async function suggestionsForNewRecord(input: SuggestLinksInput, findSimilar?: FindSimilar) {
  const [suggested, options] = await Promise.all([
    suggestLinks(input, findSimilar),
    conceptOptions(),
  ]);
  return { ...suggested, ...options };
}

export type SuggestionsAPIResponse = APIResponse<typeof suggestionsForNewRecord>;
