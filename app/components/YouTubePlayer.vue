<template>
  <!-- YouTube refuses to play (error 153) in an embed that sends no referrer. -->
  <iframe
    class="YouTubePlayer"
    loading="lazy"
    referrerpolicy="strict-origin-when-cross-origin"
    allow="encrypted-media; picture-in-picture; fullscreen; web-share"
    :class="{ 'YouTubePlayer--short': video.isShort }"
    :src="src"
    :title="title ? `YouTube video: ${title}` : 'YouTube video'"
    allowfullscreen
  />
</template>

<script setup lang="ts">
import type { YouTubeVideo } from '@shared/lib/youtube';
import { computed } from 'vue';

const { video, title } = defineProps<{
  video: YouTubeVideo;
  title?: string | null;
}>();

const src = computed(() => {
  const start = video.start > 0 ? `?start=${video.start}` : '';
  return `https://www.youtube-nocookie.com/embed/${video.id}${start}`;
});
</script>

<style scoped>
.YouTubePlayer {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  border: 0;
  border-radius: var(--radius-lg);
  background: var(--ui-bg-elevated);
}

.YouTubePlayer--short {
  max-width: 320px;
  aspect-ratio: 9 / 16;
}
</style>
