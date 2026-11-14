import { languageCodeSchema, languages } from "@triolingo/shared/languages";
import { type Settings, settingsSchema, textLimits } from "@triolingo/shared/settings";
import { ChoiceField, SelectField, TextField } from "./fields";
import { SettingsSection } from "./SettingsSection";

const firstSpeakerLabels: Record<Settings["firstSpeaker"], string> = {
  partner: "Your partner",
  learner: "You",
};

export const languageOptions = languageCodeSchema.options.map((code) => ({
  value: code,
  label: languages[code].name,
}));

export const lengthOptions = [...settingsSchema.shape.sessionMinutes.unwrap().values].map(
  (minutes) => ({
    value: minutes,
    label: `${minutes} minutes`,
  }),
);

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
    <SettingsSection id="practice" title="Practice">
      <SelectField
        label="Practice language"
        help="The voice, feedback and stats follow it."
        options={languageOptions}
        value={settings.practiceLanguage}
        onChange={(practiceLanguage) => save({ practiceLanguage })}
      />
      <TextField
        label="Topic or situation"
        help="Something to chat about or act out, like ordering at a café. Leave it empty for a free chat."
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
    </SettingsSection>
  );
}
