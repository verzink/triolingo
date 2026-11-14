import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Button } from "@base-ui/react/button";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { deletePracticeData } from "../api/practice-data";
import { Conversation } from "../conversation/context";
import { dialogBackdrop, dialogPopup } from "../ui/dialog";
import { glassButton } from "../ui/glass-button";
import { outlineButton } from "../ui/outline-button";
import { primaryButton } from "../ui/primary-button";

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
    <div className="border-t border-line pt-7">
      <p className="font-medium">Practice data</p>
      <p id={helpId} className="mt-1 text-sm text-muted">
        Conversations, recordings, feedback, mistake history and what your partner remembers.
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
          <AlertDialog.Trigger
            aria-describedby={helpId}
            className={`inline-flex items-center gap-2 ${outlineButton}`}
          >
            <Trash2 aria-hidden className="size-4" />
            Delete all practice data
          </AlertDialog.Trigger>
          <output className="text-sm">
            {deletion.isSuccess && "Your practice data has been deleted."}
          </output>
        </div>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className={dialogBackdrop} />
          <AlertDialog.Popup className={`${dialogPopup} max-w-md`}>
            <AlertDialog.Title className="text-xl font-semibold tracking-tight">
              Delete all practice data?
            </AlertDialog.Title>
            <AlertDialog.Description className="mt-2 text-muted">
              Conversations, recordings, feedback, your mistake history and what your partner
              remembers will be gone for good. Your settings stay.
            </AlertDialog.Description>
            {deletion.isError && (
              <p role="alert" className="mt-4 text-sm">
                Couldn't delete your practice data. Check that the server is running and try again.
              </p>
            )}
            <div className="mt-8 flex flex-wrap justify-end gap-3">
              <AlertDialog.Close className={glassButton}>Cancel</AlertDialog.Close>
              <Button
                disabled={deletion.isPending}
                focusableWhenDisabled
                className={primaryButton}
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
