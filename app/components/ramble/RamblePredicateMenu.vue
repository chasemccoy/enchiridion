<template>
  <Teleport to="body">
    <UDropdownMenu
      v-model:open="openModel"
      :items="items"
      :content="{ align: 'start', sideOffset: 6 }"
      :ui="{ content: 'min-w-[240px]' }"
    >
      <span
        aria-hidden="true"
        :style="anchorStyle"
      />
    </UDropdownMenu>
  </Teleport>
</template>

<script setup lang="ts">
import { existingLinkChoices } from '@app/utils/linkChoices';
import type { PredicateSlug, RecordType } from '@shared/types';
import { computed, type CSSProperties } from 'vue';

const openModel = defineModel<boolean>('open', { required: true });
const valueModel = defineModel<PredicateSlug | null>('value', { default: null });

const { draftType, linkedType } = defineProps<{
  anchorStyle: CSSProperties;
  /** What the draft would be saved as, and the kind of record the pill names: they decide the choices. */
  draftType: RecordType;
  linkedType: RecordType;
}>();

// The same short lists as the gear menu on a saved link.
const items = computed(() => {
  const current = valueModel.value;
  if (!current) return [];
  return existingLinkChoices(
    { predicate: current, direction: 'outgoing' },
    draftType,
    linkedType,
  ).choices.map((choice) => ({
    label: choice.label,
    type: 'checkbox' as const,
    checked: choice.predicate === current,
    onUpdateChecked(checked: boolean) {
      if (checked) {
        valueModel.value = choice.predicate;
        openModel.value = false;
      }
    },
  }));
});
</script>
