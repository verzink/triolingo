import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { field } from "../ui/field";

export function SelectBox({
  id,
  value,
  describedBy,
  className = "",
  onChange,
  children,
}: {
  id: string;
  value: string;
  describedBy?: string;
  className?: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <div className={`relative ${className}`}>
      <select
        id={id}
        value={value}
        aria-describedby={describedBy}
        className={`w-full appearance-none pr-10 text-sm ${field}`}
        onChange={(event) => onChange(event.currentTarget.value)}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-muted"
      />
    </div>
  );
}
