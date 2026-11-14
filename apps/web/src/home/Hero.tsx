import { Mic, Target, TrendingUp } from "lucide-react";

const features = [
  { Icon: Mic, title: "Speak naturally", line: "Out loud, no typing" },
  { Icon: TrendingUp, title: "Get feedback", line: "After every chat" },
  { Icon: Target, title: "Track progress", line: "See what improves" },
];

export function HeroText({ className }: { className: string }) {
  return (
    <div className={className}>
      <p className="text-[clamp(2.5rem,3.4vw,3rem)] leading-[1.05] font-[650] tracking-[-0.02em] text-balance">
        Practice a language <br className="max-sm:hidden" />
        in a{" "}
        <span className="bg-linear-to-r from-sky to-orchid bg-clip-text text-transparent forced-colors:bg-none forced-colors:text-[CanvasText]">
          real conversation
        </span>
      </p>
      <p className="mt-5 max-w-md text-lg text-muted">
        A patient partner for speaking practice, from small talk to job interviews.
      </p>
    </div>
  );
}

export function HeroFeatures({ className }: { className: string }) {
  return (
    <ul
      className={`flex flex-col gap-4 sm:flex-row sm:gap-x-6 lg:flex-col xl:flex-row ${className}`}
    >
      {features.map(({ Icon, title, line }) => (
        <li key={title} className="flex items-center gap-2.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-full border border-line bg-raised/70">
            <Icon aria-hidden className="size-[1.125rem] text-lavender" />
          </span>
          <span>
            <span className="block text-sm font-semibold">{title}</span>
            <span className="block text-[0.8125rem] text-muted">{line}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
