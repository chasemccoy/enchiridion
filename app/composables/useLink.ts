import useApiClient from '@app/composables/useApiClient';
import type { DeleteLinkAPIResponse, UpsertLinkAPIResponse } from '@db/queries/links';
import type { LinkInsert } from '@db/schema';
import { useMutation, useQueryClient } from '@tanstack/vue-query';

export default function useLink() {
  const { fetch } = useApiClient();
  const queryClient = useQueryClient();

  // Cards show their links (tags, highlights), and similar records are ranked by
  // the concepts they share.
  function invalidateLists() {
    queryClient.invalidateQueries({ queryKey: ['list-records'] });
    queryClient.invalidateQueries({ queryKey: ['get-similar-records'] });
  }

  function upsertLink() {
    return useMutation({
      mutationFn: (data: LinkInsert) =>
        fetch<UpsertLinkAPIResponse>(`/link`, {
          method: 'PUT',
          body: JSON.stringify(data),
        }),
      onSuccess: ({ sourceId, targetId }) => {
        ['get-record', 'get-record-by-slug', 'get-record-links', 'get-related-records'].forEach(
          (key) => {
            queryClient.invalidateQueries({ queryKey: [key, sourceId] });
            queryClient.invalidateQueries({ queryKey: [key, targetId] });
          },
        );
        invalidateLists();
      },
    });
  }

  function deleteLink() {
    return useMutation({
      mutationFn: (id: number) =>
        fetch<DeleteLinkAPIResponse>(`/link/${id}`, {
          method: 'DELETE',
        }),
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['get-record'] });
        queryClient.invalidateQueries({ queryKey: ['get-record-by-slug'] });
        queryClient.invalidateQueries({ queryKey: ['get-record-links'] });
        queryClient.invalidateQueries({ queryKey: ['get-related-records'] });
        invalidateLists();
      },
    });
  }

  return {
    upsertLink,
    deleteLink,
  };
}
