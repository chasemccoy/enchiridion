<template>
  <UModal
    :title="title"
    :description="description"
    :close="false"
    :ui="{ footer: 'justify-end' }"
  >
    <template #footer>
      <UButton
        color="neutral"
        variant="ghost"
        label="Cancel"
        autofocus
        @click="emit('close', false)"
      />
      <UButton
        color="error"
        :label="confirmLabel"
        @click="emit('close', true)"
      />
    </template>
  </UModal>
</template>

<script setup lang="ts">
const emit = defineEmits<{ close: [boolean] }>();

/** A yes-or-no question before something that can't be undone. Open it with `useConfirm`. */
const { confirmLabel = 'Delete' } = defineProps<{
  title: string;
  description?: string;
  confirmLabel?: string;
}>();
</script>
