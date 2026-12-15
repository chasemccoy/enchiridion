<template>
  <div class="LinkProperties">
    <p
      v-if="showAuthor"
      class="LinkProperties__byline"
    >
      by
      <RecordPicker
        placeholder="Search for a person…"
        :types="['entity']"
        :suggested="suggestions?.author ? [suggestions.author] : []"
        :clearLabel="author ? 'No author' : undefined"
        @pick="(r) => setOnly('created_by', r, 'author')"
        @clear="clearAll('created_by', 'author')"
      >
        <button
          type="button"
          class="LinkProperties__bylineValue"
          :class="{ 'LinkProperties__bylineValue--empty': !author }"
        >
          {{ author ? nameOf(author) : 'Add an author' }}
        </button>
      </RecordPicker>
      <template v-if="host">
        at <span class="LinkProperties__host">{{ host }}</span>
      </template>
    </p>

    <div class="LinkProperties__rows">
      <div
        v-if="showFormat"
        class="LinkProperties__row"
      >
        <span class="LinkProperties__label">
          <UIcon
            class="LinkProperties__icon"
            name="i-lucide-file"
          />
          Format
        </span>
        <RecordPicker
          placeholder="Search formats…"
          :options="suggestions?.formats ?? []"
          :suggested="suggestions?.format ? [suggestions.format] : []"
          :clearLabel="format ? 'No format' : undefined"
          @pick="(r) => setOnly('has_format', r, 'format')"
          @clear="clearAll('has_format', 'format')"
        >
          <button
            type="button"
            class="LinkProperties__value"
            :class="{ 'LinkProperties__value--empty': !format }"
          >
            {{ format ? nameOf(format) : 'Choose a format' }}
          </button>
        </RecordPicker>
      </div>

      <div
        v-for="row in rows"
        :key="row.predicate"
        class="LinkProperties__row"
      >
        <span class="LinkProperties__label">
          <UIcon
            class="LinkProperties__icon"
            :name="row.icon"
          />
          {{ row.label }}
        </span>
        <div class="LinkProperties__chips">
          <span
            v-for="link in linksFor(row.predicate)"
            :key="link.targetId"
            class="LinkProperties__chip"
          >
            {{ nameOf(link.targetId) }}
            <button
              type="button"
              class="LinkProperties__chipRemove"
              :aria-label="`Remove ${nameOf(link.targetId)}`"
              @click="remove(row.predicate, link.targetId)"
            >
              <UIcon name="i-lucide-x" />
            </button>
          </span>

          <template v-if="row.predicate === 'tagged_with'">
            <button
              v-for="tag in suggestedTags"
              :key="tag.id"
              type="button"
              class="LinkProperties__suggestion"
              :title="`Suggested: tag it with ${nameOf(tag)}`"
              @click="addLink('tagged_with', tag)"
            >
              + {{ nameOf(tag) }}
            </button>
          </template>

          <RecordPicker
            :options="row.predicate === 'tagged_with' ? (suggestions?.concepts ?? []) : undefined"
            :suggested="row.predicate === 'tagged_with' ? suggestedTags : []"
            :types="row.types"
            :excludeIds="linksFor(row.predicate).map((l) => l.targetId)"
            :placeholder="row.predicate === 'tagged_with' ? 'Search concepts…' : 'Search…'"
            @pick="(r) => addLink(row.predicate, r)"
          >
            <UButton
              color="neutral"
              variant="ghost"
              size="xs"
              icon="i-lucide-plus"
              class="LinkProperties__add"
              :label="row.predicate === 'tagged_with' ? 'Add tag' : undefined"
              :aria-label="`Add ${row.label.toLowerCase()}`"
            />
          </RecordPicker>
        </div>
      </div>

      <UDropdownMenu
        v-if="addableProperties.length"
        :items="addableProperties"
        :content="{ align: 'start' }"
        :ui="{ content: 'min-w-[260px]', itemDescription: 'text-dimmed' }"
      >
        <button
          type="button"
          class="LinkProperties__addProperty"
        >
          <UIcon
            class="LinkProperties__icon"
            name="i-lucide-plus"
          />
          Add property
        </button>
      </UDropdownMenu>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * The links of a record being added, as properties: the author in a byline, then Format, Tagged with
 * and any property added from "Add property" (About, References, Related to). The author and format
 * are filled in from suggestions until you choose them yourself; suggested tags are offered to click.
 */
import RecordPicker, { type PickedRecord } from '@app/components/RecordPicker.vue';
import useSuggestions from '@app/composables/useSuggestions';
import type { PartialLinkInsert } from '@app/views/AddRecordView.vue';
import { capitalize } from '@shared/lib/formatting';
import { getPredicateSafe, type PredicateSlug, type RecordType } from '@shared/types';
import { computed, reactive, ref, watch } from 'vue';

const links = defineModel<PartialLinkInsert[]>({ required: true });

const { recordType, url, title, text } = defineProps<{
  recordType: RecordType;
  url?: string | null;
  title?: string | null;
  /** Summary, content and notes: what the suggestions read besides the title. */
  text?: string | null;
}>();

type Row = {
  predicate: PredicateSlug;
  label: string;
  icon: string;
  hint?: string;
  types?: RecordType[];
};

// Rows with chips, in order. Format and the author have their own places above.
const ROWS: Row[] = [
  { predicate: 'tagged_with', label: 'Tagged with', icon: 'i-lucide-tag', types: ['concept'] },
  { predicate: 'about', label: 'About', icon: 'i-lucide-circle-dot', hint: 'Its main subject' },
  {
    predicate: 'references',
    label: 'References',
    icon: 'i-lucide-quote',
    hint: 'Something it mentions',
    types: ['entity', 'artifact'],
  },
  {
    predicate: 'related_to',
    label: 'Related to',
    icon: 'i-lucide-link',
    hint: 'A connection you noticed',
  },
];

// What "Add property" offers for each kind of record.
const OPTIONAL: Record<RecordType, PredicateSlug[]> = {
  artifact: ['about', 'references', 'related_to'],
  concept: ['related_to'],
  entity: ['related_to'],
};

const { data: suggestions } = useSuggestions(() => ({ url, title, text }));

// Names of records chosen or offered here, so chips don't each look their record up.
const known = reactive(new Map<number, PickedRecord>());
watch(
  suggestions,
  (s) => {
    if (!s) return;
    for (const r of [...s.formats, ...s.concepts, ...s.tags, s.author, s.format]) {
      if (r) known.set(r.id, r);
    }
  },
  { immediate: true },
);
const nameOf = (target: number | PickedRecord) => {
  const record = typeof target === 'number' ? known.get(target) : target;
  return record ? record.title || record.slug : '…';
};

const linksFor = (predicate: PredicateSlug) => links.value.filter((l) => l.predicate === predicate);
const firstTarget = (predicate: PredicateSlug) => linksFor(predicate)[0]?.targetId ?? null;

const author = computed(() => firstTarget('created_by'));
const format = computed(() => firstTarget('has_format'));

const host = computed(() => {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, '') : null;
  } catch {
    return null;
  }
});

const showAuthor = computed(() => recordType === 'artifact' || author.value !== null);
const showFormat = computed(() => recordType === 'artifact' || format.value !== null);

// Rows you've opened with "Add property", shown even while empty.
const opened = ref<PredicateSlug[]>([]);
const rows = computed(() =>
  ROWS.filter(
    ({ predicate }) =>
      predicate === 'tagged_with' ||
      opened.value.includes(predicate) ||
      linksFor(predicate).length > 0,
  ).concat(
    // Any other kind of link already on the form, so nothing is hidden.
    [...new Set(links.value.map((l) => l.predicate))]
      .filter(
        (p) => !ROWS.some((row) => row.predicate === p) && p !== 'created_by' && p !== 'has_format',
      )
      .map((predicate) => ({
        predicate,
        label: capitalize(getPredicateSafe(predicate)?.name ?? predicate),
        icon: 'i-lucide-link-2',
      })),
  ),
);

const addableProperties = computed(() =>
  OPTIONAL[recordType]
    .filter((p) => !rows.value.some((row) => row.predicate === p))
    .map((p) => {
      const row = ROWS.find((r) => r.predicate === p)!;
      return {
        label: row.label,
        description: row.hint,
        icon: row.icon,
        onSelect: () => opened.value.push(p),
      };
    }),
);

const suggestedTags = computed(() =>
  (suggestions.value?.tags ?? []).filter(
    (tag) => !linksFor('tagged_with').some((l) => l.targetId === tag.id),
  ),
);

function addLink(predicate: PredicateSlug, record: PickedRecord) {
  known.set(record.id, record);
  if (links.value.some((l) => l.predicate === predicate && l.targetId === record.id)) return;
  links.value = [...links.value, { targetId: record.id, predicate }];
}

function remove(predicate: PredicateSlug, targetId: number) {
  links.value = links.value.filter((l) => !(l.predicate === predicate && l.targetId === targetId));
}

// The author and format follow the suggestions until you pick or clear one yourself. One already on
// the form when it opens (a tweet's format, say) counts as yours.
type Field = 'author' | 'format';
const FIELDS: Record<Field, PredicateSlug> = { author: 'created_by', format: 'has_format' };
const chosen = reactive({ author: false, format: false });
// The record each was filled in with, while it still is.
const autoFilled = reactive<Record<Field, number | null>>({ author: null, format: null });

// Swap the links of each given type for the record given (or none). One assignment: the model
// only catches up once the parent re-renders, so a second change read straight after the first
// would undo it.
function replace(changes: Array<[PredicateSlug, PickedRecord | null]>) {
  for (const [, record] of changes) if (record) known.set(record.id, record);
  const predicates = changes.map(([predicate]) => predicate);
  links.value = [
    ...links.value.filter((l) => !predicates.includes(l.predicate)),
    ...changes.flatMap(([predicate, record]) =>
      record ? [{ targetId: record.id, predicate }] : [],
    ),
  ];
}

function setOnly(predicate: PredicateSlug, record: PickedRecord | null, field: Field) {
  chosen[field] = true;
  autoFilled[field] = null;
  replace([[predicate, record]]);
}

function clearAll(predicate: PredicateSlug, field: Field) {
  setOnly(predicate, null, field);
}

watch(
  () => [suggestions.value?.author ?? null, suggestions.value?.format ?? null] as const,
  ([suggestedAuthor, suggestedFormat]) => {
    if (recordType !== 'artifact') return;
    const suggested: Record<Field, PickedRecord | null> = {
      author: suggestedAuthor,
      format: suggestedFormat,
    };
    const changes: Array<[PredicateSlug, PickedRecord | null]> = [];
    for (const field of ['author', 'format'] as const) {
      if (chosen[field]) continue;
      if (firstTarget(FIELDS[field]) !== null && autoFilled[field] === null) {
        chosen[field] = true;
        continue;
      }
      changes.push([FIELDS[field], suggested[field]]);
      autoFilled[field] = suggested[field]?.id ?? null;
    }
    if (changes.length) replace(changes);
  },
);

// Something else setting one (the tweet format the add page looks up) wins over the suggestion.
watch(
  () => links.value.map((l) => `${l.predicate}:${l.targetId}`).join(),
  () => {
    for (const field of ['author', 'format'] as const) {
      const auto = autoFilled[field];
      const others = linksFor(FIELDS[field]).filter((l) => l.targetId !== auto);
      if (auto === null || others.length === 0) continue;
      chosen[field] = true;
      autoFilled[field] = null;
      links.value = links.value.filter(
        (l) => !(l.predicate === FIELDS[field] && l.targetId === auto),
      );
      return;
    }
  },
);
</script>

<style scoped>
.LinkProperties {
  display: grid;
  gap: 12px;
}

.LinkProperties__byline {
  margin-top: -12px;
  font-size: 0.875rem;
  color: var(--ui-text-muted);
}

.LinkProperties__bylineValue {
  color: var(--ui-text);
  font-weight: 500;
  border-radius: var(--radius-sm);
  cursor: pointer;

  &:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
}

.LinkProperties__bylineValue--empty,
.LinkProperties__value--empty {
  color: var(--ui-text-dimmed);
  font-weight: 400;
}

.LinkProperties__host {
  color: var(--ui-text-muted);
}

.LinkProperties__rows {
  display: grid;
}

.LinkProperties__row {
  display: grid;
  grid-template-columns: 94px 1fr;
  gap: 10px;
  align-items: start;
  padding: 3px 8px;
  margin-inline: -8px;
  border-radius: var(--radius-md);
  transition: background 0.1s ease;

  &:hover {
    background: var(--ui-bg-elevated);
  }
}

.LinkProperties__label,
.LinkProperties__addProperty {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.78rem;
  color: var(--ui-text-muted);
  padding-top: 5px;
}

.LinkProperties__addProperty {
  justify-self: start;
  padding: 6px 8px 4px;
  margin-inline: -8px;
  border-radius: var(--radius-md);
  cursor: pointer;

  &:hover {
    color: var(--ui-text);
    background: var(--ui-bg-elevated);
  }
}

.LinkProperties__icon {
  width: 13px;
  height: 13px;
  color: var(--ui-text-dimmed);
  flex-shrink: 0;
}

.LinkProperties__value {
  justify-self: start;
  padding-top: 3px;
  font-size: 0.85rem;
  color: var(--ui-text);
  cursor: pointer;
}

.LinkProperties__chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 6px;
  min-height: 28px;
}

.LinkProperties__chip {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 1px 4px 1px 8px;
  border-radius: 999px;
  background: var(--ui-bg-accented);
  font-size: 0.8rem;
  color: var(--ui-text);
}

.LinkProperties__chipRemove {
  display: inline-flex;
  padding: 2px;
  border-radius: 999px;
  color: var(--ui-text-dimmed);
  cursor: pointer;

  &:hover {
    color: var(--ui-text);
  }

  & svg {
    width: 11px;
    height: 11px;
  }
}

.LinkProperties__suggestion {
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 0.8rem;
  color: var(--ui-text-muted);
  border: 1px dashed var(--ui-border-accented);
  cursor: pointer;

  &:hover {
    color: var(--ui-text);
    border-style: solid;
  }
}
</style>
