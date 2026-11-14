import type { LanguageCode } from "@triolingo/shared/languages";
import { ArrowRight } from "lucide-react";

export function Rewrite({
  said,
  better,
  lang,
}: {
  said: string;
  better: string;
  lang: LanguageCode;
}) {
  return (
    <p className="flex flex-wrap gap-x-2">
      <span className="sr-only">You said:</span>
      <span lang={lang} className="text-muted">
        “{said}”
      </span>
      <span className="flex gap-2">
        <ArrowRight aria-hidden className="mt-1 size-4 shrink-0 text-accent-ink" />
        <span className="sr-only">Better:</span>
        <span lang={lang} className="font-semibold">
          {better}
        </span>
      </span>
    </p>
  );
}
