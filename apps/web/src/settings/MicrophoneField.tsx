import { SelectField } from "./fields";
import { microphoneChoices, systemMicrophone, useMicrophones } from "./microphones";

const help = "Your partner hears you through this one.";
const hiddenHelp = `${help} Your browser shows your microphones here once you let it use one.`;

export function MicrophoneField({
  microphoneId,
  onChange,
}: {
  microphoneId: string | null;
  onChange: (microphoneId: string | null) => void;
}) {
  const { options, listed } = microphoneChoices(useMicrophones(), microphoneId);

  return (
    <SelectField
      label="Microphone"
      help={listed ? help : hiddenHelp}
      options={options}
      value={microphoneId ?? systemMicrophone}
      onChange={(id) => onChange(id === systemMicrophone ? null : id)}
    />
  );
}
