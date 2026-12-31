<template>
  <UPopover
    v-model:open="isOpen"
    :content="{ align: 'start', sideOffset: 8 }"
    :ui="{
      content: 'dark min-w-[300px] max-w-[540px] max-h-[50vh] overflow-y-auto',
    }"
  >
    <UButton
      color="neutral"
      class="RelationshipSelect__button"
      icon="i-lucide-plus"
      label="Add link"
      :variant="variant"
      :size="size"
      :style="{ width: 'fit-content' }"
    />

    <template #content>
      <div
        v-if="currentStep === 'predicate'"
        class="RelationshipSelect__header"
      >
        <UButton
          variant="ghost"
          size="xs"
          icon="i-lucide-arrow-left"
          color="neutral"
          @click="goBackToRecordSelection"
        />

        <span class="RelationshipSelect__headerText">
          Linking to: {{ selectedRecord?.label }}
        </span>
      </div>

      <UCommandPalette
        v-if="currentStep === 'record'"
        v-model:searchTerm="searchQuery"
        placeholder="Search for a record to link..."
        size="sm"
        :groups="commandItems"
        :ui="{ input: '[&>input]:h-8 [&>input]:text-xs', item: 'RelationshipSelect__item' }"
        :fuse="{
          resultLimit: 100,
          matchAllWhenSearchEmpty: false,
        }"
        @update:modelValue="handleRecordSelect"
      />

      <UCommandPalette
        v-else-if="currentStep === 'predicate'"
        class="RelationshipSelect__choices"
        size="sm"
        :input="false"
        :groups="predicateCommandItems"
        @update:modelValue="handlePredicateSelect"
      />
    </template>
  </UPopover>
</template>

<script setup lang="ts">
import useSearch from '@app/composables/useSearch';
import { newLinkChoices } from '@app/utils/linkChoices';
import type { PredicateSlug, RecordType } from '@shared/types';
import type { DbId } from '@shared/types/api';
import type { ButtonProps, CommandPaletteItem } from '@nuxt/ui';
import { computed, nextTick, ref, watch } from 'vue';
import { getIconForRecordType } from '@app/utils';

type SearchResultItem = {
  label?: string;
  icon: string | object;
  id: string;
  recordType: RecordType;
};

const emit = defineEmits<{
  createLink: [targetRecordId: DbId, predicate: PredicateSlug];
}>();

const {
  sourceRecordId,
  sourceType,
  sourceTitle,
  variant = 'subtle',
  size = 'sm',
} = defineProps<{
  sourceRecordId?: DbId;
  /** The record the link is being added from: its type and name decide the choices and their wording. */
  sourceType: RecordType;
  sourceTitle?: string | null;
  variant?: ButtonProps['variant'];
  size?: ButtonProps['size'];
}>();

const isOpen = ref(false);
const currentStep = ref<'record' | 'predicate'>('record');
const searchQuery = ref('');
const selectedRecord = ref<SearchResultItem>();

// Always enabled so the popover shows recent records on open instead of
// the empty "No data" state. The /search endpoint returns the most recent
// records (capped at the default limit) when the query is empty.
const { data: searchResults } = useSearch(searchQuery);

const commandItems = computed(() => {
  if (!searchResults.value) return [];

  const items = searchResults.value
    .filter((record) => record.id !== sourceRecordId)
    .map((record) => ({
      id: record.id.toString(),
      label: record.title || record.content || record.slug,
      icon: getIconForRecordType(record.type),
      recordType: record.type,
      suffix: record.summary || record.content || undefined,
    }));

  return [
    {
      id: 'records',
      items,
    },
  ];
});

const predicateCommandItems = computed(() => {
  if (!selectedRecord.value) return [];

  const items = newLinkChoices(
    { type: sourceType, title: sourceTitle },
    selectedRecord.value.recordType,
  ).map(({ predicate, label, hint }) => ({ id: predicate, label, description: hint }));

  return [
    {
      id: 'predicates',
      items,
    },
  ];
});

// Start over each time it opens, not as it closes: the popover fades out, and resetting then
// would flash the search step during the fade.
watch(isOpen, (open) => {
  if (open) resetForm();
});

function handleRecordSelect(item: CommandPaletteItem) {
  if (!item) return;

  selectedRecord.value = {
    id: item.id,
    label: item.label,
    icon: item.icon || 'i-lucide-circle',
    recordType: item.recordType,
  };

  currentStep.value = 'predicate';

  // The search field that had focus is gone, and this list has none: focus the list itself, so the
  // arrow keys and Enter still work.
  void nextTick(() =>
    document.querySelector<HTMLElement>('.RelationshipSelect__choices [role="listbox"]')?.focus(),
  );
}

function handlePredicateSelect(item: CommandPaletteItem) {
  if (!item || !selectedRecord.value) return;

  emit('createLink', parseInt(selectedRecord.value.id), item.id as PredicateSlug);

  isOpen.value = false;
}

function goBackToRecordSelection() {
  currentStep.value = 'record';
  selectedRecord.value = undefined;
}

function resetForm() {
  currentStep.value = 'record';
  searchQuery.value = '';
  selectedRecord.value = undefined;
}
</script>

<style scoped>
.RelationshipSelect__header {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  padding: 6px 8px;
  border-bottom: 1px solid var(--ui-border);
}

.RelationshipSelect__headerText {
  font-size: 0.75rem;
  font-weight: 500;
  color: var(--ui-text-highlighted);
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
}

.RelationshipSelect__searchItem {
  display: flex;
  gap: 0.5rem;
  align-items: baseline;
}

.RelationshipSelect__searchItem :deep(svg) {
  flex-shrink: 0;
  width: 12px;
  height: 12px;
  color: var(--ui-text-dimmed);
  position: relative;
  top: 1px;
}

.RelationshipSelect__searchLabel {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
}

:deep(.RelationshipSelect__item) {
  & :deep(svg) {
    width: 14px;
    height: 14px;
  }
}
</style>
