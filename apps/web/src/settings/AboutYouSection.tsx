import { type Settings, settingsSchema, textLimits } from "@triolingo/shared/settings";
import { Section } from "../ui/Section";
import { CheckboxGroupField, SelectField, TextField } from "./fields";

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
    <Section title="About you">
      <div className="space-y-6">
        <TextField
          label="Your name"
          help="Your partner calls you by it."
          value={settings.name}
          maxLength={textLimits.name}
          autoComplete="given-name"
          onSave={(name) => save({ name })}
        />
        <TextField
          label="A bit about you"
          help="Work, family, hobbies, plans: whatever you'd like your partner to know and ask about."
          value={settings.aboutMe}
          maxLength={textLimits.aboutMe}
          multiline
          onSave={(aboutMe) => save({ aboutMe })}
        />
        <TextField
          label="Your first language"
          help="Your partner and the feedback take it into account."
          value={settings.nativeLanguage}
          maxLength={textLimits.nativeLanguage}
          onSave={(nativeLanguage) => save({ nativeLanguage })}
        />
        <SelectField
          label="Your level"
          help="Your partner pitches its language at this level. Auto uses the level from your latest feedback."
          options={levelOptions}
          value={settings.level}
          onChange={(level) => save({ level })}
        />
        <CheckboxGroupField
          legend="What you're practising for"
          help="Your partner picks topics and questions to match, and the feedback keeps them in mind."
          options={goalOptions}
          values={settings.goals}
          onChange={(goals) => save({ goals })}
        />
      </div>
    </Section>
  );
}
