import { languages } from "@triolingo/shared/languages";
import { type Settings, settingsSchema, textLimits } from "@triolingo/shared/settings";
import { Section } from "../ui/Section";
import { ChoiceField, SwitchField, TextField } from "./fields";
import { VoiceField } from "./VoiceField";

const personalityLabels: Record<Settings["personality"], string> = {
  friendly: "Friendly",
  curious: "Curious",
  playful: "Playful",
  direct: "Direct",
};

const personalityHints: Record<Settings["personality"], string> = {
  friendly: "Warm and relaxed, easy to talk to.",
  curious: "Interested in the small details of your life.",
  playful: "Jokes around and keeps things light.",
  direct: "Straight-talking, happy to disagree in a friendly way.",
};

const patienceLabels: Record<Settings["patience"], string> = {
  normal: "Normal",
  patient: "Patient",
  veryPatient: "Very patient",
};

const patienceHints: Record<Settings["patience"], string> = {
  normal: "Answers soon after you pause.",
  patient: "Gives you a few seconds to find your words.",
  veryPatient: "Waits through long pauses.",
};

const correctionLabels: Record<Settings["corrections"], string> = {
  off: "Off",
  rare: "Rarely",
  often: "Often",
};

const correctionHints: Record<Settings["corrections"], string> = {
  off: "Only the feedback afterwards points out mistakes.",
  rare: "Once or twice in a conversation.",
  often: "Every few turns at most.",
};

const speedOptions = [
  { value: 0.8, label: "Slower" },
  { value: 0.9, label: "A little slower" },
  { value: 1, label: "Normal" },
  { value: 1.1, label: "A little faster" },
  { value: 1.2, label: "Faster" },
];

const personalityOptions = settingsSchema.shape.personality.unwrap().options.map((personality) => ({
  value: personality,
  label: personalityLabels[personality],
  hint: personalityHints[personality],
}));

const patienceOptions = settingsSchema.shape.patience.unwrap().options.map((patience) => ({
  value: patience,
  label: patienceLabels[patience],
  hint: patienceHints[patience],
}));

const correctionOptions = settingsSchema.shape.corrections.unwrap().options.map((corrections) => ({
  value: corrections,
  label: correctionLabels[corrections],
  hint: correctionHints[corrections],
}));

export function PartnerSection({
  settings,
  save,
}: {
  settings: Settings;
  save: (patch: Partial<Settings>) => void;
}) {
  const { name: languageName, speedControl } = languages[settings.practiceLanguage];

  return (
    <Section title="Partner">
      <div className="space-y-6">
        <TextField
          label="Your partner's name"
          value={settings.partnerName}
          maxLength={textLimits.partnerName}
          autoComplete="off"
          emptyMessage="Your partner needs a name."
          onSave={(partnerName) => save({ partnerName })}
        />
        <VoiceField
          key={settings.practiceLanguage}
          language={settings.practiceLanguage}
          voice={settings.voices[settings.practiceLanguage]}
          onChange={(voice) =>
            save({ voices: { ...settings.voices, [settings.practiceLanguage]: voice } })
          }
        />
        {speedControl ? (
          <ChoiceField
            legend="Speaking speed"
            help="How fast your partner talks."
            options={speedOptions}
            value={settings.speed}
            onChange={(speed) => save({ speed })}
          />
        ) : (
          <div>
            <p className="font-medium">Speaking speed</p>
            <p className="mt-1 text-sm text-muted">
              {`${languageName} voices always speak at their normal speed.`}
            </p>
          </div>
        )}
        <ChoiceField
          legend="Personality"
          options={personalityOptions}
          value={settings.personality}
          onChange={(personality) => save({ personality })}
        />
        <ChoiceField
          legend="Patience"
          help="How long your partner waits when you pause to think. Holding Space always makes it wait."
          options={patienceOptions}
          value={settings.patience}
          onChange={(patience) => save({ patience })}
        />
        <ChoiceField
          legend="Gentle corrections"
          help="Your partner never stops you to point out a mistake. Instead it says your idea back the right way as part of its reply."
          options={correctionOptions}
          value={settings.corrections}
          onChange={(corrections) => save({ corrections })}
        />
        <SwitchField
          label="Practice goals"
          help="Your partner quietly steers the conversation towards one or two things you've been getting wrong, so you get to practise them."
          checked={settings.practiceTargets}
          onChange={(practiceTargets) => save({ practiceTargets })}
        />
        <SwitchField
          label="Memory"
          help="Your partner remembers what you share and asks about it in later conversations. While this is off, nothing new is remembered and old memories aren't used."
          checked={settings.memory}
          onChange={(memory) => save({ memory })}
        />
      </div>
    </Section>
  );
}
