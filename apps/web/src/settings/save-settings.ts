import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Settings } from "@triolingo/shared/settings";
import { settingsQuery } from "../api/queries";
import { saveSettings } from "../api/settings";

const mutationKey = ["settings"];

export function useSaveSettings(): { save: (patch: Partial<Settings>) => void; failed: boolean } {
  const queryClient = useQueryClient();
  const { mutate, isError } = useMutation({
    mutationKey,
    mutationFn: saveSettings,
    onMutate: async (patch) => {
      await queryClient.cancelQueries({ queryKey: settingsQuery.queryKey });
      queryClient.setQueryData(
        settingsQuery.queryKey,
        (settings) => settings && { ...settings, ...patch },
      );
    },
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey }) === 1) {
        void queryClient.invalidateQueries({ queryKey: settingsQuery.queryKey });
      }
    },
  });
  return { save: mutate, failed: isError };
}
