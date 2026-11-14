import { languages } from "@triolingo/shared/languages";
import { type Settings, settingsSchema, textLimits } from "@triolingo/shared/settings";
import { ChoiceField, SwitchField, TextField } from "./fields";
import { SettingsSection } from "./SettingsSection";
import { VoiceField } from "./VoiceField";

const personalityLabels: Record<Settings["personality"], string> = {
  friendly: "Friendly",
  curious: "Curious",
  playful: "Playful",
  direct: "Direct",
};

const personalityHints: Record<Settings["personality"], string> = {
  friendly: "Warm, relaxed and easy to talk to.",
  curious: "Asks about the little things in your life.",
  playful: "Jokes around and keeps it light.",
  direct: "Straight-talking and happy to disagree.",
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
  off: "Mistakes wait for the feedback.",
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
    <SettingsSection id="partner" title="Partner">
      <TextField
        label="Your partner's name"
        value={settings.partnerName}
        maxLength={textLimits.partnerName}
        autoComplete="off"
        emptyMessage="Give your partner a name."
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
        help="Hold Space and your partner always waits."
        options={patienceOptions}
        value={settings.patience}
        onChange={(patience) => save({ patience })}
      />
      <ChoiceField
        legend="Gentle corrections"
        help="Repeats your idea back the right way, without stopping you."
        options={correctionOptions}
        value={settings.corrections}
        onChange={(corrections) => save({ corrections })}
      />
      <SwitchField
        label="Practice goals"
        help="Steers the conversation toward one or two things you often get wrong."
        checked={settings.practiceTargets}
        onChange={(practiceTargets) => save({ practiceTargets })}
      />
      <SwitchField
        label="Memory"
        help="Brings up what you've shared in later conversations. While it's off, nothing new is remembered and old memories aren't used."
        checked={settings.memory}
        onChange={(memory) => save({ memory })}
      />
    </SettingsSection>
  );
}
