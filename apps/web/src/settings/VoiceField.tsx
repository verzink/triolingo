import { useQuery } from "@tanstack/react-query";
import { type LanguageCode, languages } from "@triolingo/shared/languages";
import type { Voice } from "@triolingo/shared/voices";
import { Play, Square } from "lucide-react";
import { voicesQuery } from "../api/queries";
import { useClipPlayer } from "../audio/clip-player";
import { SelectField } from "./fields";

function toOption({ id, name, accent }: Voice) {
  return { value: id, label: accent === null ? name : `${name} · ${accent}` };
}

export function VoiceField({
  language,
  voice,
  onChange,
}: {
  language: LanguageCode;
  voice: string;
  onChange: (voice: string) => void;
}) {
  const { data: voices, isError } = useQuery(voicesQuery(language));
  const player = useClipPlayer();

  if (voices === undefined) {
    return (
      <div>
        <p className="font-medium">Voice</p>
        <p className="mt-1 text-sm text-muted">
          {isError
            ? "Couldn't load the voices. Check your internet connection and reload the page."
            : "Loading voices"}
        </p>
      </div>
    );
  }

  const sampleUrl = voices.find(({ id }) => id === voice)?.sampleUrl ?? null;

  return (
    <div>
      <SelectField
        label="Voice"
        help={`How your partner sounds in ${languages[language].name}. Each language keeps its own voice.`}
        options={voices.map(toOption)}
        value={voice}
        onChange={(id) => {
          if (player.playing !== null) {
            player.toggle(player.playing);
          }
          onChange(id);
        }}
      />
      {sampleUrl !== null && (
        <SampleButton
          playing={player.playing === sampleUrl}
          onToggle={() => player.toggle(sampleUrl)}
        />
      )}
    </div>
  );
}

function SampleButton({ playing, onToggle }: { playing: boolean; onToggle: () => void }) {
  const Icon = playing ? Square : Play;
  return (
    <button
      type="button"
      className="mt-3 inline-flex items-center gap-2 rounded-md border border-line bg-surface px-3 py-1 text-sm font-medium transition-colors hover:bg-canvas"
      onClick={onToggle}
    >
      <Icon aria-hidden className="size-4" />
      {playing ? "Stop the sample" : "Play a sample"}
    </button>
  );
}
