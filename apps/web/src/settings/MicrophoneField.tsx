import { SelectField } from "./fields";
import { MicrophoneTest } from "./MicrophoneTest";
import { microphoneChoices, systemMicrophone, useMicrophones } from "./microphones";

const help = "The one you'll talk into.";
const hiddenHelp = `${help} Others show up once you allow microphone access.`;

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
