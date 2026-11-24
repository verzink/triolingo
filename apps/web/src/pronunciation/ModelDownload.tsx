import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ModelDownload } from "@triolingo/shared/health";
import { startModelDownload } from "../api/pronunciation";
import { healthQuery } from "../api/queries";
import { outlineButton } from "../ui/outline-button";

export type ModelState = { status: "unknown" | "installed" | "missing" } | ModelDownload;

export function useModelState(): ModelState {
  const { data: health } = useQuery(healthQuery);
  if (health === undefined) {
    return { status: "unknown" };
  }
  if (health.pronunciationModel) {
    return { status: "installed" };
  }
  return health.pronunciationModelDownload ?? { status: "missing" };
}

export function ModelDownloadButton({ label }: { label: string }) {
  const queryClient = useQueryClient();
  const { mutate, isPending, isError } = useMutation({
    mutationFn: startModelDownload,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: healthQuery.queryKey });
    },
  });

  return (
    <>
      <button
        type="button"
        className={`mt-3 ${outlineButton}`}
        disabled={isPending}
        onClick={() => mutate()}
      >
        {label}
      </button>
      {isError && (
        <p role="alert" className="mt-2 text-sm">
          Couldn't reach the server to start the download.
        </p>
      )}
    </>
  );
}
