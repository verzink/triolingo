import { useQuery } from "@tanstack/react-query";
import { explanationLanguages, type Settings, settingsSchema } from "@triolingo/shared/settings";
import { healthQuery } from "../api/queries";
import { Command } from "../ui/Command";
import { Section } from "../ui/Section";
import { ChoiceField, SelectField, SwitchField } from "./fields";

const strictnessLabels: Record<Settings["strictness"], string> = {
  essentials: "The ones that matter",
  everything: "All of them",
};

const strictnessHints: Record<Settings["strictness"], string> = {
  essentials: "Leaves out small slips.",
  everything: "Small slips too, marked as minor.",
};

const pronunciationHelp =
  "After each English conversation, this computer listens to it again and points out sounds that came out differently. It needs a browser with WebGPU, such as Chrome.";
const missingModelHelp = (
  <>
    {pronunciationHelp} The pronunciation model isn't installed yet: run{" "}
    <Command>bun run setup:model</Command> in the triolingo folder (a one-time 632 MB download),
    then reload this page.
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
    <Section title="Feedback">
      <div className="space-y-6">
        <SelectField
          label="Feedback language"
          help="The language your feedback is written in. Corrections and examples stay in the language you practise."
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
      </div>
    </Section>
  );
}
