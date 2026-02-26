import { languageCodeSchema, languages } from "@triolingo/shared/languages";
import { type Settings, settingsSchema, textLimits } from "@triolingo/shared/settings";
import { Section } from "../ui/Section";
import { ChoiceField, SelectField, TextField } from "./fields";

const firstSpeakerLabels: Record<Settings["firstSpeaker"], string> = {
  partner: "Your partner",
  learner: "You",
};

const languageOptions = languageCodeSchema.options.map((code) => ({
  value: code,
  label: languages[code].name,
}));

const lengthOptions = [...settingsSchema.shape.sessionMinutes.unwrap().values].map((minutes) => ({
  value: minutes,
  label: `${minutes} minutes`,
}));

const firstSpeakerOptions = settingsSchema.shape.firstSpeaker
  .unwrap()
  .options.map((speaker) => ({ value: speaker, label: firstSpeakerLabels[speaker] }));

export function PracticeSection({
  settings,
  save,
}: {
  settings: Settings;
  save: (patch: Partial<Settings>) => void;
}) {
  return (
    <Section title="Practice">
      <div className="space-y-6">
        <SelectField
          label="Language"
          help="The language you practise. Your partner's voice, the feedback and your stats follow it."
          options={languageOptions}
          value={settings.practiceLanguage}
          onChange={(practiceLanguage) => save({ practiceLanguage })}
        />
        <TextField
          label="Topic or situation"
          help="Something to talk about or a situation to act out, like ordering at a café or a job interview for a nursing role. Leave it empty for a free chat."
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
        <ChoiceField
          legend="Who speaks first"
          options={firstSpeakerOptions}
          value={settings.firstSpeaker}
          onChange={(firstSpeaker) => save({ firstSpeaker })}
        />
      </div>
    </Section>
  );
}
