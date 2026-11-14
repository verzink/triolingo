import { Check } from "lucide-react";
import { CalmOrb } from "../orb/VoiceOrb";
import { glassCard } from "../ui/glass-card";

const perks = [
  "Chats about your own life",
  "Feedback in your language",
  "A partner who lets you think",
];

export function PromoCard() {
  return (
    <div
      aria-hidden
      className={`hidden self-start overflow-hidden bg-radial-[at_50%_18%] from-violet/20 to-transparent to-60% px-6 pt-4 pb-7 xl:sticky xl:top-6 xl:block ${glassCard}`}
    >
      <div className="-mx-6">
        <CalmOrb />
      </div>
      <p className="mt-2 text-xl font-semibold tracking-tight">Practice that fits you</p>
      <p className="mt-2.5 text-[0.9375rem] text-muted">
        Share a bit about yourself and your goals, and every conversation adapts to you.
      </p>
      <ul className="mt-6 space-y-4 border-t border-line pt-6 text-[0.9375rem]">
        {perks.map((perk) => (
          <li key={perk} className="flex items-center gap-3">
            <Check aria-hidden className="size-4.5 shrink-0 text-check" />
            {perk}
          </li>
        ))}
      </ul>
    </div>
  );
}
