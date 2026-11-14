export function PageHeading({ title, subline }: { title: string; subline?: string }) {
  return (
    <div>
      <h1 tabIndex={-1} className="text-[2rem]/tight font-semibold tracking-tight">
        {title}
      </h1>
      {subline !== undefined && <p className="mt-2 text-muted">{subline}</p>}
    </div>
  );
}
