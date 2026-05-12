import { ArrowDown, ArrowUp, Minus } from "lucide-react";

const icons = { up: ArrowUp, down: ArrowDown, same: Minus };

export function ChangeIcon({ direction }: { direction: keyof typeof icons }) {
  const Icon = icons[direction];

  return <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />;
}
