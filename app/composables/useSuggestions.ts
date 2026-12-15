import useApiClient from '@app/composables/useApiClient';
import type { SuggestionsAPIResponse } from '@db/queries/suggestions';
import { keepPreviousData, useQuery } from '@tanstack/vue-query';
import { refDebounced } from '@vueuse/core';
import { computed, toValue, type MaybeRefOrGetter } from 'vue';

export type SuggestionsInput = { url?: string | null; title?: string | null; text?: string | null };

/**
 * What a record being added probably links to, and the formats and concepts to choose from. Asks
 * again a moment after the address, title or text stop changing.
 */
export default function useSuggestions(input: MaybeRefOrGetter<SuggestionsInput>) {
  const { fetch } = useApiClient();
  const current = computed(() => {
    const { url, title, text } = toValue(input);
    return { url: url?.trim() || null, title: title?.trim() || null, text: text?.trim() || null };
  });
  const settled = refDebounced(current, 600);

  return useQuery({
    queryKey: ['suggestions', settled],
    queryFn: () =>
      fetch<SuggestionsAPIResponse>('/suggestions', {
        method: 'POST',
        body: JSON.stringify(settled.value),
      }),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}
