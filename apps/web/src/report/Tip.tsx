export function Tip({ text }: { text: string }) {
  return (
    <p className="mt-2">
      <span className="font-medium">Tip:</span> {text}
    </p>
  );
}
