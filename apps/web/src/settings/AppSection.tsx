import { type Settings, settingsSchema } from "@triolingo/shared/settings";
import { Section } from "../ui/Section";
import { DeletePracticeData } from "./DeletePracticeData";
import { ChoiceField, SwitchField } from "./fields";
import { MicrophoneField } from "./MicrophoneField";

const themeLabels: Record<Settings["theme"], string> = {
  system: "Match your system",
  light: "Light",
  dark: "Dark",
};

const themeOptions = settingsSchema.shape.theme
  .unwrap()
  .options.map((theme) => ({ value: theme, label: themeLabels[theme] }));

export function AppSection({
  settings,
  save,
}: {
  settings: Settings;
  save: (patch: Partial<Settings>) => void;
}) {
  return (
    <Section title="App">
      <div className="space-y-6">
        <ChoiceField
          legend="Theme"
          options={themeOptions}
          value={settings.theme}
          onChange={(theme) => save({ theme })}
        />
        <MicrophoneField
          microphoneId={settings.microphoneId}
          onChange={(microphoneId) => save({ microphoneId })}
        />
        <SwitchField
          label="Subtitles"
          help="Show what you and your partner say during a conversation. You can still turn them on or off while you talk."
          checked={settings.subtitles}
          onChange={(subtitles) => save({ subtitles })}
        />
        <SwitchField
          label="Reduce motion"
          help="Keeps your partner still, except for a small mouth movement when it speaks, and turns off the other animations. Your system's reduced motion setting always counts too."
          checked={settings.reduceMotion}
          onChange={(reduceMotion) => save({ reduceMotion })}
        />
        <DeletePracticeData />
      </div>
    </Section>
  );
}
