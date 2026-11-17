import { useQuery } from "@tanstack/react-query";
import {
  type PartnerModelId,
  effectivePartnerModel,
  partnerModelIds,
  partnerModels,
} from "@triolingo/shared/models";
import type { Settings } from "@triolingo/shared/settings";
import { Check } from "lucide-react";
import { type CSSProperties, useId, useRef } from "react";
import { healthQuery } from "../api/queries";
import { useReducedMotion } from "../motion";
import { SettingsSection } from "./SettingsSection";
import { useSnowCanvas } from "./useSnowCanvas";

type Look = { from: string; to: string; ink: string; juice: number; nebula?: string };

type TileState = "open" | "off" | "soon";

const comingSoon = { name: "Gemini 4 Carbon", blurb: "Smartest" };

// The smarter the model, the more of its color shows through the panel. Each ink keeps a 4.5:1
// contrast with both ends of its gradient after the mix.
const iceberg: Look = { from: "#d8f7ff", to: "#39a6d2", ink: "#032536", juice: 100 };

const looks: Record<PartnerModelId, Look> = {
  "gpt-6-astra": { from: "#060a2c", to: "#2b1a6b", nebula: "#7b4fe0", ink: "#fff", juice: 90 },
  "claude-sonnet-5-5": { from: "#ffa31a", to: "#ff8000", ink: "#2b1000", juice: 80 },
};

const tileBase =
  "group relative isolate flex min-h-24 flex-col justify-end overflow-hidden rounded-2xl border p-3 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent-ink";

const tileStates: Record<TileState, string> = {
  open: "cursor-pointer border-white/10 transition-colors hover:border-white/40 has-checked:border-white has-checked:ring-1 has-checked:ring-white forced-colors:border-[CanvasText] forced-colors:has-checked:border-[Highlight]",
  // The ink comes inline, so only an important GrayText wins over it in forced colors.
  soon: "cursor-default border-white/10 forced-colors:border-[GrayText] forced-colors:text-[GrayText]!",
  off: "cursor-not-allowed border-dashed border-white/20 bg-white/4 text-muted forced-colors:border-[GrayText] forced-colors:text-[GrayText]",
};

function paint({ from, to, ink, juice, nebula }: Look): CSSProperties {
  const tint = (color: string) => `color-mix(in oklab, ${color} ${juice}%, var(--color-raised))`;
  const layers = [`linear-gradient(135deg, ${tint(from)}, ${tint(to)})`];
  if (nebula !== undefined) {
    layers.unshift(`radial-gradient(circle at 100% 0, ${tint(nebula)}, transparent 70%)`);
  }
  return { color: ink, backgroundImage: layers.join(", ") };
}

export function ModelSection({
  settings,
  save,
}: {
  settings: Settings;
  save: (patch: Partial<Settings>) => void;
}) {
  const name = useId();
  const noteId = useId();
  const { data: health } = useQuery(healthQuery);
  const chosen = settings.partnerModel;
  // Without the health check every tile stays open: the server swaps an unavailable model anyway.
  const effective = health === undefined ? chosen : effectivePartnerModel(chosen, health.models);
  const swapped = effective !== chosen;

  return (
    <SettingsSection
      id="model"
      title="Model"
      help="The AI that talks with you and writes your feedback. Smartest first."
    >
      <div>
        <div className="grid grid-cols-3 gap-2">
          <ModelTile
            name={name}
            title={comingSoon.name}
            blurb={comingSoon.blurb}
            look={iceberg}
            state="soon"
          />
          {partnerModelIds.map((id) => (
            <ModelTile
              key={id}
              name={name}
              title={partnerModels[id].name}
              blurb={partnerModels[id].blurb}
              look={looks[id]}
              state={(health?.models[id] ?? true) ? "open" : "off"}
              checked={id === effective}
              noteId={swapped && id === effective ? noteId : undefined}
              onChoose={() => save({ partnerModel: id })}
            />
          ))}
        </div>
        {swapped && (
          <p id={noteId} className="mt-3 text-sm text-muted">
            {`${partnerModels[chosen].name} is temporarily unavailable, so ${partnerModels[effective].name} takes its place.`}
          </p>
        )}
      </div>
    </SettingsSection>
  );
}

function ModelTile({
  name,
  title,
  blurb,
  look,
  state,
  checked = false,
  noteId,
  onChoose,
}: {
  name: string;
  title: string;
  blurb: string;
  look: Look;
  state: TileState;
  checked?: boolean;
  noteId?: string | undefined;
  onChoose?: () => void;
}) {
  const titleId = useId();
  const blurbId = useId();
  const soonId = useId();
  const off = state === "off";
  const describedBy = [blurbId, state === "soon" ? soonId : undefined, noteId].filter(Boolean);

  return (
    <label style={off ? undefined : paint(look)} className={`${tileBase} ${tileStates[state]}`}>
      <input
        type="radio"
        name={name}
        checked={checked}
        disabled={state !== "open"}
        aria-labelledby={titleId}
        aria-describedby={describedBy.join(" ")}
        className="sr-only"
        onChange={onChoose}
      />
      {!off && <Snow />}
      <span
        aria-hidden
        className="absolute top-2 right-2 hidden size-5 place-items-center rounded-full bg-white text-panel group-has-checked:grid"
      >
        <Check strokeWidth={3} className="size-3.5" />
      </span>
      <span id={titleId} className="text-sm leading-snug font-semibold">
        {title}
      </span>
      <span id={blurbId} className="mt-0.5 text-xs">
        {off ? "Temporarily unavailable" : blurb}
      </span>
      {state === "soon" && (
        <span
          id={soonId}
          className="mt-1.5 w-fit rounded-xl border border-current/30 px-2 py-0.5 text-[0.6875rem] leading-tight font-semibold"
        >
          Coming soon
        </span>
      )}
    </label>
  );
}

function Snow() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useSnowCanvas(canvas, useReducedMotion());

  return (
    <canvas
      ref={canvas}
      aria-hidden
      className="absolute inset-0 -z-10 size-full forced-colors:hidden"
    />
  );
}
