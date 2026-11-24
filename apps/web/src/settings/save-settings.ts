import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Settings } from "@triolingo/shared/settings";
import { healthQuery, settingsQuery } from "../api/queries";
import { saveSettings } from "../api/settings";

const mutationKey = ["settings"];

export function useSaveSettings(): { save: (patch: Partial<Settings>) => void; failed: boolean } {
  const queryClient = useQueryClient();
  const isLastSave = () => queryClient.isMutating({ mutationKey }) === 1;
  const { mutate, isError } = useMutation({
    mutationKey,
    mutationFn: saveSettings,
    onMutate: async (patch) => {
      await queryClient.cancelQueries({ queryKey: settingsQuery.queryKey });
      const previous = queryClient.getQueryData(settingsQuery.queryKey);
      queryClient.setQueryData(
        settingsQuery.queryKey,
        (settings) => settings && { ...settings, ...patch },
      );
      return previous;
    },
    onError: (_error, _patch, previous) => {
      if (isLastSave()) {
        queryClient.setQueryData(settingsQuery.queryKey, previous);
      }
    },
    onSuccess: (_settings, patch) => {
      if (patch.pronunciationCheck === true) {
        void queryClient.invalidateQueries({ queryKey: healthQuery.queryKey });
      }
    },
    onSettled: () => {
      if (isLastSave()) {
        void queryClient.invalidateQueries({ queryKey: settingsQuery.queryKey });
      }
    },
  });
  return { save: mutate, failed: isError };
}
