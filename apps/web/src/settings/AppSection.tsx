import type { Settings } from "@triolingo/shared/settings";
import { DeletePracticeData } from "./DeletePracticeData";
import { SwitchField } from "./fields";
import { MicrophoneField } from "./MicrophoneField";
import { SettingsSection } from "./SettingsSection";

export function AppSection({
  settings,
  save,
}: {
  settings: Settings;
  save: (patch: Partial<Settings>) => void;
}) {
  return (
    <SettingsSection id="app" title="App">
      <MicrophoneField
        microphoneId={settings.microphoneId}
        onChange={(microphoneId) => save({ microphoneId })}
      />
      <SwitchField
        label="Subtitles"
        help="Show what you both say. You can also turn them on or off mid-conversation."
        checked={settings.subtitles}
        onChange={(subtitles) => save({ subtitles })}
      />
      <SwitchField
        label="Reduce motion"
        help="Keeps the voice orb still and turns off other animations. Your system's setting counts too."
        checked={settings.reduceMotion}
        onChange={(reduceMotion) => save({ reduceMotion })}
      />
      <DeletePracticeData />
    </SettingsSection>
  );
}
