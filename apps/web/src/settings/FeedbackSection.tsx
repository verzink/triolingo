import { useQuery } from "@tanstack/react-query";
import { explanationLanguages, type Settings, settingsSchema } from "@triolingo/shared/settings";
import { healthQuery } from "../api/queries";
import { Command } from "../ui/Command";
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
const missingModelHelp = (
  <>
    {pronunciationHelp} Its 632 MB model isn't installed yet. Run{" "}
    <Command>bun run setup:model</Command> in the project folder, then reload this page.
  </>
);

const languageOptions = settingsSchema.shape.explanationLanguage
  .unwrap()
  .options.map((code) => ({ value: code, label: explanationLanguages[code] }));

const strictnessOptions = settingsSchema.shape.strictness.unwrap().options.map((strictness) => ({
  value: strictness,
  label: strictnessLabels[strictness],
  hint: strictnessHints[strictness],
}));

export function FeedbackSection({
  settings,
  save,
}: {
  settings: Settings;
  save: (patch: Partial<Settings>) => void;
}) {
  const { data: health } = useQuery(healthQuery);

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
      <SwitchField
        label="Check my pronunciation"
        help={health?.pronunciationModel === false ? missingModelHelp : pronunciationHelp}
        checked={settings.pronunciationCheck}
        onChange={(pronunciationCheck) => save({ pronunciationCheck })}
      />
    </SettingsSection>
  );
}
