import { Switch } from "@base-ui/react/switch";
import { type HTMLInputAutoCompleteAttribute, type ReactNode, useId, useState } from "react";

const box = "mt-2 w-full max-w-md rounded-md border border-muted bg-surface px-3 py-2";
const tick = "mt-1 size-4 accent-accent";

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
  const save = (field: HTMLInputElement | HTMLTextAreaElement) => {
    const trimmed = field.value.trim();
    field.value = trimmed;
    const isMissing = required && trimmed === "";
    setMissing(isMissing);
    if (!isMissing && trimmed !== value) {
      onSave(trimmed);
    }
  };

  return (
    <div>
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      <Help id={helpId} text={help} />
      {multiline ? (
        <textarea
          key={value}
          id={id}
          rows={4}
          defaultValue={value}
          maxLength={maxLength}
          required={required}
          aria-invalid={missing || undefined}
          aria-describedby={describedBy}
          className={box}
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
        <p id={messageId} role="alert" className="mt-1 text-sm font-medium">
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

  return (
    <Fieldset legend={legend} help={help}>
      {options.map((option, index) => {
        const id = `${name}${index}`;
        const hintId = `${id}hint`;
        return (
          <div key={option.value} className="grid grid-cols-[auto_1fr] gap-x-3">
            <input
              id={id}
              type="radio"
              name={name}
              checked={option.value === value}
              aria-describedby={option.hint === undefined ? undefined : hintId}
              className={tick}
              onChange={() => onChange(option.value)}
            />
            <label htmlFor={id}>{option.label}</label>
            {option.hint !== undefined && (
              <p id={hintId} className="col-start-2 text-sm text-muted">
                {option.hint}
              </p>
            )}
          </div>
        );
      })}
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
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      <Help id={helpId} text={help} />
      <select
        id={id}
        value={value}
        aria-describedby={helpId}
        className={box}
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
      {options.map((option) => (
        <label key={option.value} className="flex gap-3">
          <input
            type="checkbox"
            checked={values.includes(option.value)}
            className={tick}
            onChange={(event) => toggle(option.value, event.currentTarget.checked)}
          />
          {option.label}
        </label>
      ))}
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
  help: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  const helpId = `${id}help`;

  return (
    <div className="flex gap-3">
      <Switch.Root
        id={id}
        nativeButton
        render={(props) => <button {...props} />}
        checked={checked}
        onCheckedChange={(next) => onChange(next)}
        aria-describedby={helpId}
        className="flex h-6 w-11 shrink-0 items-center rounded-full border border-muted bg-surface p-0.5 transition-colors data-checked:justify-end data-checked:border-accent data-checked:bg-accent forced-colors:border-[ButtonText] forced-colors:bg-[Canvas] forced-colors:forced-color-adjust-none forced-colors:data-checked:border-[Highlight] forced-colors:data-checked:bg-[Highlight]"
      >
        <Switch.Thumb className="size-4.5 rounded-full bg-muted transition-colors data-checked:bg-surface forced-colors:bg-[ButtonText] forced-colors:data-checked:bg-[HighlightText]" />
      </Switch.Root>
      <div>
        <label htmlFor={id} className="font-medium">
          {label}
        </label>
        <Help id={helpId} text={help} />
      </div>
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
      <legend className="font-medium">{legend}</legend>
      <Help id={helpId} text={help} />
      <div className="mt-2 space-y-2">{children}</div>
    </fieldset>
  );
}

function Help({ id, text }: { id: string; text: string | undefined }) {
  if (text === undefined) {
    return null;
  }
  return (
    <p id={id} className="mt-1 text-sm text-muted">
      {text}
    </p>
  );
}
