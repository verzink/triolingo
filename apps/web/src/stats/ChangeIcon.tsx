import { ArrowDown, ArrowUp, Minus } from "lucide-react";

const icons = { up: ArrowUp, down: ArrowDown, same: Minus };

export type Change = { direction: keyof typeof icons; text: string };

export function ChangeIcon({ direction }: Pick<Change, "direction">) {
  const Icon = icons[direction];

  return <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />;
}
