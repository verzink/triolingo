import { SelectField } from "./fields";
import { MicrophoneTest } from "./MicrophoneTest";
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
  const { devices, listAgain } = useMicrophones();
  const { options, listed } = microphoneChoices(devices, microphoneId);

  return (
    <div>
      <SelectField
        label="Microphone"
        help={listed ? help : hiddenHelp}
        options={options}
        value={microphoneId ?? systemMicrophone}
        onChange={(id) => onChange(id === systemMicrophone ? null : id)}
      />
      <MicrophoneTest microphoneId={microphoneId} onOpen={listAgain} />
    </div>
  );
}
