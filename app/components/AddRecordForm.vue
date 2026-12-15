<template>
  <form
    ref="formRef"
    class="AddRecordForm"
    @submit.prevent
  >
    <TitleField
      v-model="modelValue.title"
      autofocus
    />

    <LinkProperties
      v-model="links"
      :recordType="recordType"
      :url="url"
      :title="modelValue.title"
      :text="suggestionText"
    />

    <UTextarea
      v-model="notes"
      class="AddRecordForm__thought"
      variant="none"
      placeholder="What struck you?"
      :rows="4"
      autoresize
    />

    <AttachmentGallery
      v-if="files && files.length > 0"
      v-model="files"
      @fileUpload="handleFileUpload"
      @fileDelete="handleFileDelete"
    />

    <div class="AddRecordForm__detailsBar">
      <button
        type="button"
        class="AddRecordForm__detailsToggle"
        :aria-expanded="showDetails"
        @click="toggleDetails"
      >
        <UIcon
          name="i-lucide-chevron-right"
          class="AddRecordForm__detailsChevron"
          :class="{ 'AddRecordForm__detailsChevron--open': showDetails }"
        />
        Type, files and other details
      </button>

      <USwitch
        v-model="modelValue.isCurated"
        label="Curated"
        size="lg"
      />
    </div>

    <div
      v-if="showDetails"
      class="AddRecordForm__details"
    >
      <RecordTypeSelectButton
        v-if="modelValue.type"
        v-model="modelValue.type"
      />

      <MarkdownEditor
        v-model="content"
        class="AddRecordForm__content"
        placeholder="Main content of the record"
      />

      <RecordMetadataSheet
        v-model:summary="summary"
        v-model:url="url"
        v-model:slug="slug"
        :published="createdAt"
        :style="{ '--metadata-sheet-label-width': '94px', '--metadata-sheet-gap': '10px' }"
        :with-notes="false"
        with-slug
      />

      <FileUploadButton
        class="AddRecordForm__upload"
        @fileUpload="handleFileUpload"
      />
    </div>

    <UButton
      type="submit"
      size="xl"
      class="AddRecordForm__submitButton"
      color="neutral"
      :disabled="!isDirty"
      block
      @click="handleSubmit"
    >
      Save record
    </UButton>
  </form>
</template>

<script setup lang="ts">
import RecordTypeSelectButton from '@app/components/RecordTypeSelectButton.vue';
import type { RecordInsert, RecordSelect } from '@db/schema';
import { ref, useTemplateRef, watch, computed } from 'vue';
import { formatDate, slugify } from '@shared/lib/formatting';
import TitleField from '@app/components/TitleField.vue';
import FileUploadButton from '@app/components/FileUploadButton.vue';
import MarkdownEditor from '@app/components/MarkdownEditor.vue';
import type {
  NewRecordData,
  PartialLinkInsert,
  PartialMediaInsert,
} from '@app/views/AddRecordView.vue';
import AttachmentGallery from '@app/components/AttachmentGallery.vue';
import { mediaFileToDataURL, nullableStringField } from '@app/utils';
import RecordMetadataSheet from '@app/components/RecordMetadataSheet.vue';
import LinkProperties from '@app/components/LinkProperties.vue';

const modelValue = defineModel<RecordSelect | RecordInsert>({ required: true });

const files = defineModel<PartialMediaInsert[]>('files', { default: () => [] });

const links = defineModel<PartialLinkInsert[]>('links', { default: () => [] });

const emit = defineEmits<{
  save: [data: NewRecordData];
}>();

const content = nullableStringField(modelValue, 'content');
const summary = nullableStringField(modelValue, 'summary');
const url = nullableStringField(modelValue, 'url');
const notes = nullableStringField(modelValue, 'notes');

// A new record is an artifact until you say otherwise, which is also the column's default.
const recordType = computed(() => modelValue.value.type ?? 'artifact');

const formRef = useTemplateRef('formRef');

const isDirty = ref(false);

const slug = computed({
  get() {
    const { slug, title } = modelValue.value;
    if (slug && slug !== '') return slug;
    else if (title) return slugify(title);
    else return '';
  },
  set(value: string) {
    modelValue.value = {
      ...modelValue.value,
      slug: value,
    };
  },
});

const createdAt = computed(() => {
  if (!modelValue.value?.contentCreatedAt) return null;
  return formatDate(modelValue.value.contentCreatedAt);
});

watch(
  () => modelValue,
  () => {
    isDirty.value = true;
  },
  { deep: true },
);

function handleSubmit() {
  if (formRef.value?.checkValidity()) {
    emit('save', {
      record: { ...modelValue.value, slug: slug.value },
      links: links.value,
      files: files.value,
    });
  }
}

async function handleFileUpload(file: File) {
  const dataURL = await mediaFileToDataURL(file);
  if (!dataURL) return;

  const type = file.type.includes('image')
    ? 'image'
    : file.type.includes('video')
      ? 'video'
      : 'pdf';
  files.value.push({ url: dataURL, type: type, file });
}

function handleFileDelete({ url }: { url?: string }) {
  if (!url) return;
  files.value = files.value.filter((file) => file.url !== url);
}

// The summary, content and your thought, for the suggestions to read besides the title.
const suggestionText = computed(() =>
  [summary.value, content.value, notes.value].filter(Boolean).join('\n\n'),
);

// The details open by themselves when something arrives in them (a shared page's text), unless
// you've opened or closed them yourself.
const showDetails = ref(false);
const detailsToggled = ref(false);
function toggleDetails() {
  detailsToggled.value = true;
  showDetails.value = !showDetails.value;
}
watch(
  () => !!content.value?.trim(),
  (hasContent) => {
    if (hasContent && !detailsToggled.value) showDetails.value = true;
  },
  { immediate: true },
);
</script>

<style scoped>
.AddRecordForm {
  display: flex;
  flex-direction: column;
  gap: 20px;
  height: 100%;
  flex-grow: 1;
}

:deep(.AddRecordForm__submitButton) {
  margin-top: auto;
}

.AddRecordForm__content {
  width: 100%;
}

.AddRecordForm__actions {
  display: flex;
  column-gap: 8px;
  row-gap: 12px;
  align-items: center;
  margin-bottom: -4px;
  flex-wrap: wrap;
}

.AddRecordForm__thought {
  width: 100%;

  & :deep(textarea) {
    padding-inline: 0;
    font-size: 0.95rem;
  }
}

.AddRecordForm__detailsBar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.AddRecordForm__detailsToggle {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 0.8rem;
  color: var(--ui-text-muted);
  cursor: pointer;

  &:hover {
    color: var(--ui-text);
  }
}

.AddRecordForm__detailsChevron {
  width: 14px;
  height: 14px;
  transition: transform 0.15s ease;
}

.AddRecordForm__detailsChevron--open {
  transform: rotate(90deg);
}

.AddRecordForm__details {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.AddRecordForm__upload {
  align-self: flex-start;
}
</style>
