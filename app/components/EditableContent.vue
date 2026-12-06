<template>
  <div
    class="EditableContent"
    :class="{ 'EditableContent--editing': isEditing }"
  >
    <template v-if="isEditing">
      <div
        class="EditableContent__editor"
        @keydown.escape.stop.prevent="handleCancel"
        @keydown.meta.enter.stop.prevent="handleSave"
        @keydown.ctrl.enter.stop.prevent="handleSave"
      >
        <MarkdownEditor
          v-model="draft"
          :placeholder="placeholder"
          autofocus
        />
      </div>

      <div class="EditableContent__actions">
        <UButton
          color="neutral"
          variant="ghost"
          size="sm"
          label="Cancel"
          icon="i-lucide-x"
          @click="handleCancel"
        />
        <UButton
          color="primary"
          variant="ghost"
          size="sm"
          label="Save"
          icon="i-lucide-check"
          @click="handleSave"
        />
      </div>
    </template>

    <!-- Not a <button>: the writing can hold links. -->
    <div
      v-else
      role="button"
      tabindex="0"
      class="EditableContent__view"
      :aria-label="modelValue ? 'Edit content' : 'Add content'"
      @click="handleViewClick"
      @keydown.enter.self="startEditing"
      @keydown.space.self.prevent="startEditing"
    >
      <MarkdownRender
        v-if="modelValue"
        :source="modelValue"
      />
      <span
        v-else
        class="EditableContent__placeholder"
      >
        {{ placeholder }}
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import MarkdownEditor from '@app/components/MarkdownEditor.vue';
import MarkdownRender from '@app/components/MarkdownRender.vue';
import { ref } from 'vue';
import { useRouter } from 'vue-router';

const modelValue = defineModel<string | null | undefined>();

const { placeholder = 'Write something about this record' } = defineProps<{
  placeholder?: string;
}>();

const router = useRouter();
const isEditing = ref(false);
const draft = ref('');

function startEditing() {
  draft.value = modelValue.value ?? '';
  isEditing.value = true;
}

// A click on a link follows it (in the app, for a link to one of its records);
// a click anywhere else edits, unless it ends a text selection.
function handleViewClick(event: MouseEvent) {
  const link = (event.target as Element).closest('a');
  if (!link) {
    if (window.getSelection()?.isCollapsed !== false) startEditing();
    return;
  }
  const isPlainClick = !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
  if (isPlainClick && link.origin === window.location.origin) {
    event.preventDefault();
    router.push(link.pathname + link.search + link.hash);
  }
}

function handleSave() {
  const next = draft.value.trim();
  modelValue.value = next.length > 0 ? next : null;
  isEditing.value = false;
}

function handleCancel() {
  draft.value = '';
  isEditing.value = false;
}
</script>

<style scoped>
.EditableContent {
  position: relative;
  display: grid;
  gap: 6px;
}

.EditableContent__view {
  position: relative;
  display: block;
  width: 100%;
  text-align: left;
  background: transparent;
  border: none;
  border-radius: var(--radius-xl);
  padding: 7px 10px;
  cursor: text;
  font: inherit;
  color: inherit;
  transition: background-color 120ms ease;
}

.EditableContent__view:hover,
.EditableContent__view:focus-visible {
  background-color: var(--ui-bg-elevated);
  outline: none;
}

.EditableContent__placeholder {
  color: var(--ui-text-dimmed);
  font-size: 0.8rem;
}

.EditableContent__editor {
  padding: 7px 10px;
  background-color: var(--ui-bg-elevated);
  border-radius: var(--radius-xl);
}

.EditableContent__actions {
  display: flex;
  gap: 2px;
  align-items: center;
  justify-content: flex-end;
  padding-inline: 10px;
}
</style>
