import { explanationLanguages, type Settings, settingsSchema } from "@triolingo/shared/settings";
import { Section } from "../ui/Section";
import { ChoiceField, SelectField } from "./fields";

const strictnessLabels: Record<Settings["strictness"], string> = {
  essentials: "The ones that matter",
  everything: "All of them",
};

const strictnessHints: Record<Settings["strictness"], string> = {
  essentials: "Leaves out small slips.",
  everything: "Small slips too, marked as minor.",
};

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
      </div>
    </Section>
  );
}
