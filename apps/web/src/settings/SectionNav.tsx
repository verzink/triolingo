import {
  AudioLines,
  ClipboardCheck,
  MessagesSquare,
  SlidersHorizontal,
  Sparkles,
  User,
} from "lucide-react";
import { useEffect, useState } from "react";

const sections = [
  { id: "model", title: "Model", Icon: Sparkles },
  { id: "about-you", title: "About you", Icon: User },
  { id: "practice", title: "Practice", Icon: MessagesSquare },
  { id: "partner", title: "Partner", Icon: AudioLines },
  { id: "feedback", title: "Feedback", Icon: ClipboardCheck },
  { id: "app", title: "App", Icon: SlidersHorizontal },
] as const;

type SectionId = (typeof sections)[number]["id"];

export function SectionNav() {
  const current = useCurrentSection();

  return (
    <nav aria-label="Sections" className="lg:sticky lg:top-6 lg:self-start">
      <ul className="flex flex-wrap gap-2 lg:flex-col lg:gap-1">
        {sections.map(({ id, title, Icon }) => (
          <li key={id}>
            <a
              href={`#${id}`}
              data-current={id === current || undefined}
              className="flex items-center gap-3 rounded-full border border-line px-3.5 py-1.5 text-sm font-semibold text-ink/80 transition-colors hover:text-ink data-current:border-transparent data-current:bg-selected data-current:text-ink forced-colors:border-[Canvas] forced-colors:data-current:border-[Highlight] lg:rounded-xl lg:border-transparent lg:px-4 lg:py-3 lg:text-base"
            >
              <Icon aria-hidden className="size-5 max-lg:hidden" />
              {title}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function sectionTop(id: string): number {
  return document.getElementById(id)?.getBoundingClientRect().top ?? Infinity;
}

function useCurrentSection(): SectionId {
  const [current, setCurrent] = useState<SectionId>(sections[0].id);

  useEffect(() => {
    const update = () => {
      const passed = sections.filter(({ id }) => sectionTop(id) <= innerHeight / 3);
      const atBottom = Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight;
      // The last sections never scroll up to the line. At the bottom a followed link wins.
      const linked = sections.find(({ id }) => {
        const top = sectionTop(id);
        return location.hash === `#${id}` && top >= 0 && top < innerHeight;
      });
      const section = atBottom ? (linked ?? sections.at(-1)) : passed.at(-1);
      setCurrent(section?.id ?? sections[0].id);
    };
    update();
    addEventListener("scroll", update, { passive: true });
    addEventListener("resize", update);
    addEventListener("hashchange", update);
    return () => {
      removeEventListener("scroll", update);
      removeEventListener("resize", update);
      removeEventListener("hashchange", update);
    };
  }, []);

  return current;
}
