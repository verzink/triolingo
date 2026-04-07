import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Button } from "@base-ui/react/button";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { deletePracticeData } from "../api/practice-data";
import { Conversation } from "../conversation/context";
import { outlineButton } from "../ui/outline-button";

const filled =
  "rounded-md border border-accent bg-accent px-3 py-1 text-sm font-medium text-canvas";

export function DeletePracticeData() {
  const helpId = useId();
  const queryClient = useQueryClient();
  const conversation = Conversation.useActorRef();
  const [open, setOpen] = useState(false);
  const deletion = useMutation({
    mutationFn: deletePracticeData,
    onSuccess: () => {
      setOpen(false);
      queryClient.removeQueries({ queryKey: ["sessions"] });
      conversation.send({ type: "FORGET" });
    },
  });

  return (
    <div>
      <p className="font-medium">Practice data</p>
      <p id={helpId} className="mt-1 text-sm text-muted">
        Your conversations with their recordings and feedback, your mistake history and what your
        partner remembers about you.
      </p>
      <AlertDialog.Root
        open={open}
        onOpenChange={(next) => {
          if (next) {
            deletion.reset();
          }
          setOpen(next);
        }}
      >
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <AlertDialog.Trigger aria-describedby={helpId} className={outlineButton}>
            Delete all practice data
          </AlertDialog.Trigger>
          <output className="text-sm">
            {deletion.isSuccess && "Your practice data has been deleted."}
          </output>
        </div>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="fixed inset-0 bg-canvas/80" />
          <AlertDialog.Popup className="fixed top-1/2 left-1/2 w-96 max-w-[calc(100vw-3rem)] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-line bg-surface p-6 shadow-lg">
            <AlertDialog.Title className="text-lg font-semibold">
              Delete all practice data?
            </AlertDialog.Title>
            <AlertDialog.Description className="mt-2 text-muted">
              Every conversation with its recording and feedback, your mistake history and
              everything your partner remembers will be gone for good. Your settings stay.
            </AlertDialog.Description>
            {deletion.isError && (
              <p role="alert" className="mt-4 text-sm">
                Couldn't delete your practice data. Check that the server is running and try again.
              </p>
            )}
            <div className="mt-6 flex justify-end gap-3">
              <AlertDialog.Close className={outlineButton}>Cancel</AlertDialog.Close>
              <Button
                disabled={deletion.isPending}
                focusableWhenDisabled
                className={filled}
                onClick={() => deletion.mutate()}
              >
                Delete everything
              </Button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </div>
  );
}
