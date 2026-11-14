import { Dialog } from "@base-ui/react/dialog";
import { useQuery } from "@tanstack/react-query";
import { textLimits } from "@triolingo/shared/settings";
import { SlidersHorizontal } from "lucide-react";
import { settingsQuery } from "../api/queries";
import { ChoiceField, SelectField, TextField } from "../settings/fields";
import { languageOptions, lengthOptions } from "../settings/PracticeSection";
import { useSaveSettings } from "../settings/save-settings";
import { dialogBackdrop, dialogPopup } from "../ui/dialog";
import { primaryButton } from "../ui/primary-button";

// Escape closes the dialog without a blur, and the topic field only saves on blur.
function blurField(open: boolean) {
  if (!open && document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
}

export function QuickSetup() {
  return (
    <Dialog.Root onOpenChange={blurField}>
      <Dialog.Trigger className="inline-flex h-14 items-center justify-center gap-3 rounded-2xl border border-white/15 bg-surface/60 px-8 text-lg font-semibold text-ink transition-colors hover:border-white/25 hover:bg-raised/80">
        <SlidersHorizontal aria-hidden className="size-5" />
        Quick setup
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className={dialogBackdrop} />
        <Dialog.Popup className={`${dialogPopup} max-w-md`}>
          <Dialog.Title className="text-xl font-semibold tracking-tight">Quick setup</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-muted">
            Changes save as you go.
          </Dialog.Description>
          <SetupFields />
          <div className="mt-8 flex justify-end">
            <Dialog.Close className={primaryButton}>Done</Dialog.Close>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function SetupFields() {
  const { data: settings, isError } = useQuery(settingsQuery);
  const { save, failed } = useSaveSettings();

  if (settings === undefined) {
    return (
      <p className="mt-6 text-muted">
        {isError
          ? "Couldn't load your settings. Check that the server is running."
          : "Loading your settings"}
      </p>
    );
  }
  return (
    <div className="mt-6 space-y-6">
      <SelectField
        label="Practice language"
        help="The language you'll speak with your partner."
        options={languageOptions}
        value={settings.practiceLanguage}
        onChange={(practiceLanguage) => save({ practiceLanguage })}
      />
      <TextField
        label="Topic or situation"
        help="Like ordering at a café or a job interview. Leave it empty for a free chat."
        value={settings.context}
        maxLength={textLimits.context}
        multiline
        onSave={(context) => save({ context })}
      />
      <ChoiceField
        legend="Conversation length"
        options={lengthOptions}
        value={settings.sessionMinutes}
        onChange={(sessionMinutes) => save({ sessionMinutes })}
      />
      {failed && (
        <p role="alert" className="text-sm">
          Couldn't save your last change. Check that the server is running and try again.
        </p>
      )}
    </div>
  );
}
