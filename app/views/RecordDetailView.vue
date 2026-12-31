<template>
  <Head>
    <title v-if="record?.title">{{ record.title }} | Enchiridion</title>
  </Head>

  <template v-if="record">
    <ConceptDetail
      v-if="record.type === 'concept'"
      v-model="record"
      :links="links"
      :relatedRecords="relatedRecords"
      @fileDelete="handleMediaDelete"
      @createLink="handleCreateLink"
      @deleteLink="handleDeleteLink"
      @updatePredicate="handleUpdatePredicate"
    />
    <RecordDetail
      v-else
      v-model="record"
      :links="links"
      :relatedRecords="relatedRecords"
      :similarRecords="similarRecords"
      @fileUpload="handleFileUpload"
      @fileDelete="handleMediaDelete"
      @createLink="handleCreateLink"
      @connectSimilar="handleConnectSimilar"
      @deleteLink="handleDeleteLink"
      @updatePredicate="handleUpdatePredicate"
      @deleteRecord="handleDeleteRecord"
      @deleteHighlight="handleDeleteHighlight"
      @paste="handlePaste"
    />
  </template>
</template>

<script setup lang="ts">
import RecordDetail from '@app/components/RecordDetail.vue';
import useApiClient from '@app/composables/useApiClient';
import useRecord from '@app/composables/useRecord';
import useMedia from '@app/composables/useMedia';
import useConfirm from '@app/composables/useConfirm';
import { computed, onBeforeUnmount, onDeactivated, ref, toRaw, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Head } from '@unhead/vue/components';
import type { GetRecordBySlugAPIResponse } from '@db/queries/records';
import { useQueryClient } from '@tanstack/vue-query';
import type { LinkInsert, LinkSelect, RecordInsert } from '@db/schema';
import type { Predicate, PredicateSlug } from '@shared/types';
import useLink from '@app/composables/useLink';
import type { DbId } from '@shared/types/api';
import useRelatedRecords from '@app/composables/useRelatedRecords';
import ConceptDetail from '@app/components/ConceptDetail.vue';

const router = useRouter();
const route = useRoute();
const toast = useToast();
const { getRecordBySlug, getRecordLinks, upsertRecord, deleteRecord, getSimilarRecords } =
  useRecord();
const { uploadMedia, deleteMedia, deleteMediaForRecord } = useMedia();
const { fetch: apiFetch } = useApiClient();
const { upsertLink, deleteLink } = useLink();
const confirm = useConfirm();

const record = ref<GetRecordBySlugAPIResponse | undefined>();

const recordSlug = computed(() => route.params.slug as string);
const { data, isError } = getRecordBySlug(recordSlug);

const recordId = computed(() => record.value?.id ?? null);
const isRecordFetched = computed(() => !!recordId.value);

const { data: links } = getRecordLinks(recordId, isRecordFetched);
const { data: similarRecords } = getSimilarRecords(recordId, isRecordFetched);

const { data: relatedRecords } = useRelatedRecords(recordSlug, isRecordFetched);

const { mutate: mutateRecord } = upsertRecord();
const { mutate: upsertLinkMutation } = upsertLink();
const { mutate: deleteLinkMutation } = deleteLink();

const { mutate: uploadMediaMutation } = uploadMedia();
const { mutate: deleteMediaMutation } = deleteMedia();
const { mutate: deleteMediaForRecordMutation } = deleteMediaForRecord();
const { mutate: deleteRecordMutation } = deleteRecord();

const queryClient = useQueryClient();

// Edits save a second after the last change (at most five seconds after the first), and a pending save always
// goes out before the page moves on: switching records, leaving the view or closing the tab sends it at once.
// A shared debounce used to swap a pending save for the next record's no-op one, losing the edit (a curate
// undone by opening another record within a second). Only real edits save: loading a record, or the server's
// answer, never writes it back. A save sends only the columns that differ from the server's copy, so a change made
// elsewhere meanwhile (the iOS app curating it, say) isn't overwritten by this tab's older value. A save that fails
// says so, and the edit stays: Retry, or the next edit, sends it again.
const SAVE_DELAY = 1000;
const SAVE_MAX_WAIT = 5000;
/** The columns an edit can change; a save sends only those that differ from `serverCopy`. */
const EDITABLE: Array<keyof RecordInsert> = [
  'slug',
  'type',
  'title',
  'url',
  'isCurated',
  'summary',
  'content',
  'notes',
  'source',
  'contentCreatedAt',
  'contentUpdatedAt',
];
let pending: { data: RecordInsert; slug: string } | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let firstPendingAt = 0;
/** Saves sent and not yet answered: a refetch landing meanwhile may predate them, so it isn't shown. */
let inFlight = 0;
/** The record as last loaded or sent, serialized: a change matching it isn't an edit. */
let lastSynced: string | null = null;
/** The server's copy as last loaded or saved: what a save is diffed against. */
let serverCopy: Partial<RecordInsert> | null = null;

function changedColumns(data: RecordInsert): Partial<RecordInsert> {
  const changed: Partial<RecordInsert> = {};
  for (const key of EDITABLE) {
    if (JSON.stringify(data[key] ?? null) !== JSON.stringify(serverCopy?.[key] ?? null)) {
      (changed as Record<string, unknown>)[key] = data[key] ?? null;
    }
  }
  return changed;
}

/**
 * Sends the pending edit now. `keepalive` is for a page that's going away (the tab closing or hidden): the browser
 * finishes a keepalive request after the page is gone, where it would cancel an ordinary one.
 */
function flushSave(options: { keepalive?: boolean } = {}) {
  clearTimeout(timer);
  timer = undefined;
  if (!pending) return;
  const { data, slug } = pending;
  pending = null;
  const changed = changedColumns(data);
  if (Object.keys(changed).length === 0) return;
  if (options.keepalive) {
    serverCopy = { ...serverCopy, ...changed };
    apiFetch('/record', {
      method: 'PUT',
      body: JSON.stringify({ id: data.id, slug: data.slug, ...changed }),
      keepalive: true,
    }).catch(() => {
      // The page is going away; if it stays after all, the edit goes again with the next one.
      if (!pending) pending = { data, slug };
    });
    return;
  }
  inFlight += 1;
  mutateRecord({ id: data.id, slug: data.slug, ...changed } as RecordInsert, {
    onSuccess: (saved) => {
      inFlight -= 1;
      serverCopy = { ...serverCopy, ...saved };
      // The cached copy shows what was saved, so coming back to the record never shows (or re-saves) the old one.
      queryClient.setQueryData<GetRecordBySlugAPIResponse>(['get-record-by-slug', slug], (old) =>
        old ? { ...old, ...saved } : old,
      );
    },
    onError: (error) => {
      inFlight -= 1;
      // Keep the edit to send again, unless a newer one is already waiting (it carries this change too).
      if (!pending) pending = { data, slug };
      toast.add({
        title: 'Couldn’t save your changes',
        description: error.message.slice(0, 250),
        color: 'error',
        icon: 'i-lucide-circle-alert',
        actions: [{ label: 'Retry', onClick: () => flushSave() }],
      });
    },
  });
}

function scheduleSave(data: RecordInsert, slug: string) {
  if (pending && pending.data.id !== data.id) flushSave();
  if (!pending) firstPendingAt = Date.now();
  // A JSON copy: an edit can leave reactive proxies inside the record, which structuredClone refuses.
  pending = { data: JSON.parse(JSON.stringify(data)), slug };
  clearTimeout(timer);
  const wait = Math.min(SAVE_DELAY, Math.max(0, firstPendingAt + SAVE_MAX_WAIT - Date.now()));
  timer = setTimeout(flushSave, wait);
}

function flushBeforeLeaving() {
  flushSave({ keepalive: true });
}

function flushWhenHidden() {
  // Safari on a phone may never fire pagehide for a tab it discards, but always reports it hidden first.
  if (document.visibilityState === 'hidden') flushSave({ keepalive: true });
}

watch(recordSlug, () => flushSave());
onDeactivated(() => flushSave());
onBeforeUnmount(() => flushSave());
window.addEventListener('pagehide', flushBeforeLeaving);
document.addEventListener('visibilitychange', flushWhenHidden);
onBeforeUnmount(() => {
  window.removeEventListener('pagehide', flushBeforeLeaving);
  document.removeEventListener('visibilitychange', flushWhenHidden);
});

watch(
  data,
  () => {
    if (!data.value) return;
    // Never over an edit still waiting to save or being saved: the server's copy is older than what's on screen.
    if (record.value?.id === data.value.id && (pending || inFlight > 0)) return;
    record.value = structuredClone(toRaw(data.value));
    serverCopy = structuredClone(toRaw(data.value));
    lastSynced = JSON.stringify(record.value);
  },
  { immediate: true },
);

watch(
  record,
  () => {
    if (!record.value) return;
    const serialized = JSON.stringify(record.value);
    if (serialized === lastSynced) return;
    lastSynced = serialized;
    scheduleSave(record.value, recordSlug.value);
  },
  { deep: true },
);

watch(isError, () => {
  if (isError.value) {
    toast.add({
      title: 'Record not found',
      description: `Could not find a record for slug “${recordSlug.value}”`,
      color: 'error',
    });
  }
});

function handleFileUpload(file: File) {
  if (!recordId.value) return;

  uploadMediaMutation({
    file,
    recordId: recordId.value,
  });
}

function handlePaste(event: ClipboardEvent) {
  const data = event.clipboardData?.items;
  const items = Array.from(data ?? []);

  for (const item of items) {
    if (
      item.kind === 'file' &&
      (item.type.startsWith('image/') || item.type.startsWith('video/'))
    ) {
      const file = item.getAsFile();

      if (file) {
        event.preventDefault();
        handleFileUpload(file);
        return;
      }
    }
  }
}

function handleMediaDelete({ mediaId }: { mediaId?: number }) {
  if (!recordId.value || !mediaId) return;
  deleteMediaMutation(mediaId);
}

function showLinkError(title: string, error: Error) {
  toast.add({
    title,
    description: error.message.slice(0, 250),
    color: 'error',
    icon: 'i-lucide-circle-alert',
  });
}

function handleCreateLink({ link }: { link: LinkInsert }) {
  upsertLinkMutation(link, {
    onError: (error) => showLinkError('Couldn’t add the link', error),
  });
}

// One click, so it says where the row went and offers the way back. The gear under "Related to" changes the type.
function handleConnectSimilar(similar: { id: DbId; title: string | null }) {
  if (!recordId.value) return;
  upsertLinkMutation(
    { sourceId: recordId.value, targetId: similar.id, predicate: 'related_to' },
    {
      onSuccess: (link) =>
        toast.add({
          title: similar.title ? `Connected to “${similar.title}”` : 'Connected',
          color: 'success',
          actions: [
            {
              label: 'Undo',
              color: 'neutral',
              variant: 'outline',
              onClick: () => handleDeleteLink({ linkId: link.id }),
            },
          ],
        }),
      onError: (error) => showLinkError('Couldn’t connect the record', error),
    },
  );
}

function handleDeleteLink({ linkId }: { linkId: DbId }) {
  deleteLinkMutation(linkId);
}

function handleUpdatePredicate({ link, predicate }: { link: LinkSelect; predicate: Predicate }) {
  upsertLinkMutation(
    { ...link, predicate: predicate.slug as PredicateSlug },
    { onError: (error) => showLinkError('Couldn’t change the link', error) },
  );
}

// A highlight is its own record, deleted from its source's page, which stays open.
async function handleDeleteHighlight(id: DbId) {
  const confirmed = await confirm({
    title: 'Delete this highlight?',
    description: 'It will be removed from your library. This can’t be undone.',
    confirmLabel: 'Delete highlight',
  });
  if (!confirmed) return;
  deleteRecordMutation(id, {
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['get-record-links'] });
      queryClient.invalidateQueries({ queryKey: ['get-similar-records'] });
      toast.add({ title: 'Highlight deleted', color: 'success' });
    },
    onError: (error) =>
      toast.add({
        title: 'Couldn’t delete the highlight',
        description: error.message.slice(0, 250),
        color: 'error',
        icon: 'i-lucide-circle-alert',
      }),
  });
}

// Media first, then the record, as the iOS app does: deleting the record first would drop its media rows and leave
// the files on voyager's disk with nothing pointing at them.
async function handleDeleteRecord(id: DbId) {
  const title = record.value?.title?.trim();
  const confirmed = await confirm({
    title: title ? `Delete “${title}”?` : 'Delete this record?',
    description:
      'It will be removed from your library, along with its links. This can’t be undone.',
    confirmLabel: 'Delete record',
  });
  if (!confirmed) return;
  // A pending edit to a record about to be deleted has nowhere to go.
  pending = null;
  clearTimeout(timer);
  if (record.value?.media && record.value.media.length > 0) {
    deleteMediaForRecordMutation(id, {
      onSuccess: () => deleteRecordAndLeave(id),
      onError: (error) =>
        toast.add({
          title: 'Couldn’t delete the record',
          description: error.message.slice(0, 250),
          color: 'error',
          icon: 'i-lucide-circle-alert',
        }),
    });
  } else {
    deleteRecordAndLeave(id);
  }
}

function deleteRecordAndLeave(id: DbId) {
  deleteRecordMutation(id, {
    onSuccess: (record) => {
      // Pop up to the parent list route (the index) when a detail child was
      // open, so the deleted record's now-dead URL doesn't linger. Carry the
      // query along — the index keeps all its toolbar state (filters, search,
      // view) there, and a bare path push would wipe it.
      const parentRoute = route.matched[route.matched.length - 2];
      if (route.matched.length > 1 && parentRoute) {
        router.push({ path: parentRoute.path, query: route.query });
      }

      toast.add({
        title: 'Record deleted',
        description: `The record with slug “${record[0]?.slug}” has been deleted.`,
        color: 'success',
      });
    },
    onError: (error) =>
      toast.add({
        title: 'Couldn’t delete the record',
        description: error.message.slice(0, 250),
        color: 'error',
        icon: 'i-lucide-circle-alert',
      }),
  });
}
</script>
