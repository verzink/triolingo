import { Switch } from "@base-ui/react/switch";
import { Check, ChevronDown } from "lucide-react";
import { type HTMLInputAutoCompleteAttribute, type ReactNode, useId, useState } from "react";
import { chip } from "../ui/chip";
import { field } from "../ui/field";

const box = `mt-2.5 block w-full ${field}`;
const heading = "block font-medium";
// Drawn by hand to match the dark fields; forced colors get the native controls back.
const control =
  "size-4.5 shrink-0 appearance-none border border-white/25 bg-field transition-colors checked:border-check checked:bg-check forced-colors:appearance-auto";
const radio = `rounded-full checked:inset-ring-4 checked:inset-ring-field ${control}`;

export function TextField({
  label,
  help,
  value,
  maxLength,
  multiline,
  autoComplete,
  emptyMessage,
  onSave,
}: {
  label: string;
  help?: string;
  value: string;
  maxLength: number;
  multiline?: boolean;
  autoComplete?: HTMLInputAutoCompleteAttribute;
  emptyMessage?: string;
  onSave: (value: string) => void;
}) {
  const id = useId();
  const helpId = `${id}help`;
  const messageId = `${id}message`;
  const required = emptyMessage !== undefined;
  const [missing, setMissing] = useState(false);
  const describedBy =
    [help !== undefined && helpId, missing && messageId].filter(Boolean).join(" ") || undefined;
  const save = (input: HTMLInputElement | HTMLTextAreaElement) => {
    const trimmed = input.value.trim();
    input.value = trimmed;
    const isMissing = required && trimmed === "";
    setMissing(isMissing);
    if (!isMissing && trimmed !== value) {
      onSave(trimmed);
    }
  };

  return (
    <div>
      <label htmlFor={id} className={heading}>
        {label}
      </label>
      <Help id={helpId} text={help} />
      {multiline ? (
        <textarea
          key={value}
          id={id}
          rows={3}
          defaultValue={value}
          maxLength={maxLength}
          required={required}
          aria-invalid={missing || undefined}
          aria-describedby={describedBy}
          className={`resize-y ${box}`}
          onBlur={(event) => save(event.currentTarget)}
        />
      ) : (
        <input
          key={value}
          id={id}
          type="text"
          defaultValue={value}
          maxLength={maxLength}
          autoComplete={autoComplete}
          required={required}
          aria-invalid={missing || undefined}
          aria-describedby={describedBy}
          className={box}
          onBlur={(event) => save(event.currentTarget)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.currentTarget.blur();
            }
          }}
        />
      )}
      {missing && (
        <p id={messageId} role="alert" className="mt-1.5 text-sm font-medium">
          {emptyMessage}
        </p>
      )}
    </div>
  );
}

export function ChoiceField<Value extends string | number>({
  legend,
  help,
  options,
  value,
  onChange,
}: {
  legend: string;
  help?: string;
  options: readonly { value: Value; label: string; hint?: string }[];
  value: Value;
  onChange: (value: Value) => void;
}) {
  const name = useId();
  const hinted = options.some((option) => option.hint !== undefined);

  return (
    <Fieldset legend={legend} help={help}>
      <div
        className={
          hinted
            ? "divide-y divide-line overflow-hidden rounded-xl border border-white/12 bg-field"
            : "flex flex-wrap gap-2"
        }
      >
        {options.map((option, index) => {
          const id = `${name}${index}`;
          const hintId = `${id}hint`;
          const input = (
            <input
              id={id}
              type="radio"
              name={name}
              checked={option.value === value}
              aria-describedby={option.hint === undefined ? undefined : hintId}
              className={hinted ? `relative z-10 ${radio}` : `${radio} focus-visible:outline-none`}
              onChange={() => onChange(option.value)}
            />
          );
          return hinted ? (
            // The label's overlay makes the whole row clickable and keeps the hint a description.
            <div
              key={option.value}
              className="relative grid grid-cols-[auto_1fr] items-center gap-x-3 px-3.5 py-2.5 transition-colors hover:bg-raised/60 has-checked:bg-selected/70"
            >
              {input}
              <label htmlFor={id} className="font-medium after:absolute after:inset-0">
                {option.label}
              </label>
              {option.hint !== undefined && (
                <p id={hintId} className="col-start-2 text-sm text-muted">
                  {option.hint}
                </p>
              )}
            </div>
          ) : (
            <label key={option.value} className={chip}>
              {input}
              {option.label}
            </label>
          );
        })}
      </div>
    </Fieldset>
  );
}

export function SelectField<Value extends string>({
  label,
  help,
  options,
  value,
  onChange,
}: {
  label: string;
  help: string;
  options: readonly { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
}) {
  const id = useId();
  const helpId = `${id}help`;

  return (
    <div>
      <label htmlFor={id} className={heading}>
        {label}
      </label>
      <Help id={helpId} text={help} />
      <div className="relative">
        <select
          id={id}
          value={value}
          aria-describedby={helpId}
          className={`appearance-none pr-10 ${box}`}
          onChange={(event) => {
            const chosen = event.currentTarget.value;
            const option = options.find((candidate) => candidate.value === chosen);
            if (option !== undefined) {
              onChange(option.value);
            }
          }}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden
          className="pointer-events-none absolute right-3.5 bottom-3.5 size-4 text-muted"
        />
      </div>
    </div>
  );
}

export function CheckboxGroupField<Value extends string>({
  legend,
  help,
  options,
  values,
  onChange,
}: {
  legend: string;
  help: string;
  options: readonly { value: Value; label: string }[];
  values: readonly Value[];
  onChange: (values: Value[]) => void;
}) {
  const toggle = (toggled: Value, checked: boolean) => {
    onChange(
      options
        .filter((option) => (option.value === toggled ? checked : values.includes(option.value)))
        .map((option) => option.value),
    );
  };

  return (
    <Fieldset legend={legend} help={help}>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label key={option.value} className={chip}>
            <span className="relative grid place-items-center">
              <input
                type="checkbox"
                checked={values.includes(option.value)}
                className={`peer rounded-[0.3125rem] focus-visible:outline-none ${control}`}
                onChange={(event) => toggle(option.value, event.currentTarget.checked)}
              />
              <Check
                aria-hidden
                strokeWidth={3}
                className="pointer-events-none absolute size-3 text-panel opacity-0 peer-checked:opacity-100 forced-colors:hidden"
              />
            </span>
            {option.label}
          </label>
        ))}
      </div>
    </Fieldset>
  );
}

export function SwitchField({
  label,
  help,
  checked,
  onChange,
}: {
  label: string;
  help: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  const helpId = `${id}help`;

  return (
    <div className="flex items-start justify-between gap-6">
      <div>
        <label htmlFor={id} className={heading}>
          {label}
        </label>
        <Help id={helpId} text={help} />
      </div>
      <Switch.Root
        id={id}
        nativeButton
        render={(props) => <button {...props} />}
        checked={checked}
        onCheckedChange={(next) => onChange(next)}
        aria-describedby={helpId}
        className="flex h-6 w-11 shrink-0 items-center rounded-full border border-white/15 bg-raised p-0.5 transition-colors data-checked:justify-end data-checked:border-accent-bright data-checked:bg-accent forced-colors:border-[ButtonText] forced-colors:bg-[Canvas] forced-colors:forced-color-adjust-none forced-colors:data-checked:border-[Highlight] forced-colors:data-checked:bg-[Highlight]"
      >
        <Switch.Thumb className="size-4.5 rounded-full bg-muted transition-colors data-checked:bg-white forced-colors:bg-[ButtonText] forced-colors:data-checked:bg-[HighlightText]" />
      </Switch.Root>
    </div>
  );
}

function Fieldset({
  legend,
  help,
  children,
}: {
  legend: string;
  help: string | undefined;
  children: ReactNode;
}) {
  const helpId = useId();

  return (
    <fieldset aria-describedby={help === undefined ? undefined : helpId}>
      <legend className={heading}>{legend}</legend>
      <Help id={helpId} text={help} />
      <div className="mt-2.5">{children}</div>
    </fieldset>
  );
}

function Help({ id, text }: { id: string; text: ReactNode }) {
  if (text === undefined) {
    return null;
  }
  return (
    <p id={id} className="mt-1 text-sm text-muted">
      {text}
    </p>
  );
}
