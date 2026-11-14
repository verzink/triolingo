export function Command({ children }: { children: string }) {
  return (
    <code className="rounded-md border border-line bg-raised/70 px-1.5 py-0.5 text-[0.9em] whitespace-nowrap">
      {children}
    </code>
  );
}
