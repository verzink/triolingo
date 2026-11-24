import { explanationLanguages, type Settings, settingsSchema } from "@triolingo/shared/settings";
import {
  type ModelState,
  ModelDownloadButton,
  useModelState,
} from "../pronunciation/ModelDownload";
import { ChoiceField, SelectField, SwitchField } from "./fields";
import { SettingsSection } from "./SettingsSection";

const strictnessLabels: Record<Settings["strictness"], string> = {
  essentials: "The ones that matter",
  everything: "All of them",
};

const strictnessHints: Record<Settings["strictness"], string> = {
  essentials: "Leaves out small slips.",
  everything: "Small slips too, marked as minor.",
};

const pronunciationHelp =
  "After English conversations, this computer listens again for sounds that came out differently. Needs a browser with WebGPU, like Chrome.";

const languageOptions = settingsSchema.shape.explanationLanguage
  .unwrap()
  .options.map((code) => ({ value: code, label: explanationLanguages[code] }));

const strictnessOptions = settingsSchema.shape.strictness.unwrap().options.map((strictness) => ({
  value: strictness,
  label: strictnessLabels[strictness],
  hint: strictnessHints[strictness],
}));

function modelNote(model: ModelState, checkOn: boolean): string | null {
  if (model.status === "downloading") {
    return `Downloading its 632 MB model: ${model.percent}%.`;
  }
  if (model.status === "failed") {
    return `Its 632 MB model didn't download (${model.message}).`;
  }
  if (model.status === "missing") {
    return checkOn
      ? "Its 632 MB model isn't installed yet."
      : "Turning it on downloads its 632 MB model once.";
  }
  return null;
}

export function FeedbackSection({
  settings,
  save,
}: {
  settings: Settings;
  save: (patch: Partial<Settings>) => void;
}) {
  const model = useModelState();
  const note = modelNote(model, settings.pronunciationCheck);
  const canStart =
    model.status === "failed" || (model.status === "missing" && settings.pronunciationCheck);

  return (
    <SettingsSection id="feedback" title="Feedback">
      <SelectField
        label="Feedback language"
        help="Corrections and examples stay in the language you practice."
        options={languageOptions}
        value={settings.explanationLanguage}
        onChange={(explanationLanguage) => save({ explanationLanguage })}
      />
      <ChoiceField
        legend="Mistakes in the feedback"
        options={strictnessOptions}
        value={settings.strictness}
        onChange={(strictness) => save({ strictness })}
      />
      <div>
        <SwitchField
          label="Check my pronunciation"
          help={note === null ? pronunciationHelp : `${pronunciationHelp} ${note}`}
          checked={settings.pronunciationCheck}
          onChange={(pronunciationCheck) => save({ pronunciationCheck })}
        />
        {canStart && (
          <ModelDownloadButton
            label={model.status === "failed" ? "Try again" : "Download it now"}
          />
        )}
      </div>
    </SettingsSection>
  );
}
