<template>
  <UDropdownMenu
    size="sm"
    :items="menuItems"
    :ui="{
      content: 'min-w-[200px]',
      item: 'PredicateSelect__item',
    }"
    :content="{
      align: 'start',
      alignOffset: 10,
      sideOffset: 4,
    }"
  >
    <UButton
      color="neutral"
      variant="link"
      trailingIcon="i-lucide-settings"
      size="sm"
      class="PredicateSelect__button"
      :aria-label="label"
    />
  </UDropdownMenu>
</template>

<script setup lang="ts">
import { existingLinkChoices, type LinkDirection } from '@app/utils/linkChoices';
import { getPredicate, type Predicate, type PredicateSlug, type RecordType } from '@shared/types';
import { computed } from 'vue';

const emit = defineEmits<{
  'select:predicate': [Predicate];
  'delete:link': [];
}>();

const {
  predicate,
  linkDirection = 'outgoing',
  viewedType,
  linkedType,
} = defineProps<{
  /** The link's type as stored. The check mark follows this, so it only moves once a change is saved. */
  predicate: PredicateSlug;
  linkDirection?: LinkDirection;
  /** The type of the record whose page this is. */
  viewedType: RecordType;
  /** The type of the record at the other end. */
  linkedType: RecordType;
}>();

const options = computed(() =>
  existingLinkChoices({ predicate, direction: linkDirection }, viewedType, linkedType),
);

const label = computed(() => options.value.current.label);

// A list with one entry is the link's own type, with nothing to switch to (a highlight's), so
// the menu is just Delete.
const typeItems = computed(() =>
  options.value.choices.length < 2
    ? []
    : options.value.choices.map((choice) => ({
        label: choice.label,
        type: 'checkbox' as const,
        checked: choice.predicate === predicate,
        onUpdateChecked(checked: boolean) {
          if (checked && choice.predicate !== predicate) {
            emit('select:predicate', getPredicate(choice.predicate));
          }
        },
      })),
);

const menuItems = computed(() => [
  ...(typeItems.value.length ? [typeItems.value] : []),
  [
    {
      label: 'Delete',
      icon: 'i-lucide-trash',
      color: 'error' as const,
      onSelect() {
        emit('delete:link');
      },
    },
  ],
]);
</script>

<style scoped>
:global(.PredicateSelect__button) {
  gap: 2px;
}

:global(.PredicateSelect__button svg) {
  width: 14px;
  height: 14px;
  color: var(--ui-text-dimmed);
}

/* match the menu icons (check mark / Delete) to 14px, like the other menus */
:global(.PredicateSelect__item svg) {
  width: 14px;
  height: 14px;
}
</style>
