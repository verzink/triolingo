import { type Settings, settingsSchema, textLimits } from "@triolingo/shared/settings";
import { CheckboxGroupField, SelectField, TextField } from "./fields";
import { SettingsSection } from "./SettingsSection";

const levelLabels: Record<Settings["level"], string> = {
  auto: "Auto",
  A2: "A2 · Elementary",
  B1: "B1 · Intermediate",
  B2: "B2 · Upper intermediate",
  C1: "C1 · Advanced",
  C2: "C2 · Proficient",
};

const goalLabels: Record<Settings["goals"][number], string> = {
  everyday: "Everyday life",
  work: "Work",
  interviews: "Job interviews",
  travel: "Travel",
  exams: "Speaking exams",
};

const levelOptions = settingsSchema.shape.level
  .unwrap()
  .options.map((level) => ({ value: level, label: levelLabels[level] }));

const goalOptions = settingsSchema.shape.goals
  .unwrap()
  .element.options.map((goal) => ({ value: goal, label: goalLabels[goal] }));

export function AboutYouSection({
  settings,
  save,
}: {
  settings: Settings;
  save: (patch: Partial<Settings>) => void;
}) {
  return (
    <SettingsSection id="about-you" title="About you">
      <TextField
        label="Your name"
        help="What your partner calls you."
        value={settings.name}
        maxLength={textLimits.name}
        autoComplete="given-name"
        onSave={(name) => save({ name })}
      />
      <TextField
        label="A bit about you"
        help="Work, family, hobbies, plans: things you'd like to talk about."
        value={settings.aboutMe}
        maxLength={textLimits.aboutMe}
        multiline
        onSave={(aboutMe) => save({ aboutMe })}
      />
      <TextField
        label="Your first language"
        help="Conversations and feedback take it into account."
        value={settings.nativeLanguage}
        maxLength={textLimits.nativeLanguage}
        onSave={(nativeLanguage) => save({ nativeLanguage })}
      />
      <SelectField
        label="Your level"
        help="Sets the level your partner speaks at. Auto follows your latest feedback."
        options={levelOptions}
        value={settings.level}
        onChange={(level) => save({ level })}
      />
      <CheckboxGroupField
        legend="What you're practicing for"
        help="Shapes the topics, questions and feedback."
        options={goalOptions}
        values={settings.goals}
        onChange={(goals) => save({ goals })}
      />
    </SettingsSection>
  );
}
