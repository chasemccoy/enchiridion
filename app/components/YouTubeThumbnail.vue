<template>
  <img
    loading="lazy"
    decoding="async"
    alt=""
    :src="src"
    @load="handleLoad"
    @error="useFallback"
  />
</template>

<script setup lang="ts">
import type { YouTubeVideo } from '@shared/lib/youtube';
import { computed, ref, watch } from 'vue';

const { video } = defineProps<{ video: YouTubeVideo }>();

// Every video has the 480px `hqdefault`; only HD ones have `maxresdefault`.
const isFallback = ref(false);

const src = computed(
  () =>
    `https://i.ytimg.com/vi/${video.id}/${isFallback.value ? 'hqdefault' : 'maxresdefault'}.jpg`,
);

watch(
  () => video.id,
  () => (isFallback.value = false),
);

function useFallback() {
  isFallback.value = true;
}

/** YouTube answers a missing size with a 120px gray stand-in, which counts as loaded. */
function handleLoad(event: Event) {
  if ((event.target as HTMLImageElement).naturalWidth <= 120) useFallback();
}
</script>
