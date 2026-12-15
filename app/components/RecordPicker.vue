<template>
  <UPopover
    v-model:open="isOpen"
    :content="{ align: 'start', sideOffset: 6 }"
    :ui="{ content: 'dark w-[320px] max-h-[50vh] overflow-y-auto' }"
  >
    <slot />

    <template #content>
      <UCommandPalette
        v-model:searchTerm="searchTerm"
        size="sm"
        :placeholder="placeholder"
        :groups="groups"
        :ui="{ input: '[&>input]:h-8 [&>input]:text-xs' }"
        :fuse="{ resultLimit: 50, matchAllWhenSearchEmpty: true }"
        @update:modelValue="handleSelect"
      />
    </template>
  </UPopover>
</template>

<script setup lang="ts">
/**
 * Pick a record for a link from the add form: from a list given (formats, concepts), or by searching
 * the library for records of the given types. Suggestions come first.
 */
import useSearch from '@app/composables/useSearch';
import { getIconForRecordType } from '@app/utils';
import type { RecordType } from '@shared/types';
import type { CommandPaletteGroup, CommandPaletteItem } from '@nuxt/ui';
import { computed, ref, watch } from 'vue';

export type PickedRecord = { id: number; title: string | null; slug: string; type: RecordType };

const emit = defineEmits<{ pick: [PickedRecord]; clear: [] }>();

const {
  options,
  suggested = [],
  types,
  excludeIds = [],
  placeholder = 'Search…',
  clearLabel,
} = defineProps<{
  /** Choose from these. Without them, the picker searches the library. */
  options?: PickedRecord[];
  suggested?: PickedRecord[];
  /** When searching, the kinds of record that fit. */
  types?: RecordType[];
  /** Already chosen, so not offered. */
  excludeIds?: number[];
  placeholder?: string;
  /** Offer a way to remove the current choice, with this label. */
  clearLabel?: string;
}>();

const isOpen = ref(false);
const searchTerm = ref('');
watch(isOpen, (open) => {
  if (open) searchTerm.value = '';
});

const { data: searchResults } = useSearch(
  searchTerm,
  computed(() => isOpen.value && !options),
);

const toItem = (record: PickedRecord, suffix?: string): CommandPaletteItem => ({
  id: String(record.id),
  label: record.title || record.slug,
  icon: getIconForRecordType(record.type),
  suffix,
  record,
});

const groups = computed<CommandPaletteGroup[]>(() => {
  const excluded = new Set(excludeIds);
  const fresh = (record: PickedRecord) => !excluded.has(record.id);
  const offered = suggested.filter(fresh);
  const offeredIds = new Set(offered.map((r) => r.id));
  const pool = (
    options ??
    (searchResults.value ?? []).map((r) => ({
      id: r.id,
      title: r.title,
      slug: r.slug,
      type: r.type,
    }))
  ).filter((r) => fresh(r) && !offeredIds.has(r.id) && (!types || types.includes(r.type)));

  return [
    ...(offered.length
      ? [{ id: 'suggested', items: offered.map((r) => toItem(r, 'Suggested')) }]
      : []),
    { id: 'all', items: pool.map((r) => toItem(r)), ignoreFilter: !options },
    ...(clearLabel
      ? [{ id: 'clear', items: [{ id: 'clear', label: clearLabel, icon: 'i-lucide-x' }] }]
      : []),
  ];
});

function handleSelect(item: CommandPaletteItem | undefined) {
  if (!item) return;
  if (item.id === 'clear') emit('clear');
  else emit('pick', item.record as PickedRecord);
  isOpen.value = false;
}
</script>
