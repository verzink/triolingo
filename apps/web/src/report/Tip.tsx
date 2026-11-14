export function Tip({ text, lang }: { text: string; lang?: string }) {
  return (
    <p className="mt-2">
      <span className="font-semibold text-accent-ink">Tip:</span> <span lang={lang}>{text}</span>
    </p>
  );
}
