import { type ReactNode, useId } from "react";

const box = "mt-2 w-full max-w-md rounded-md border border-muted bg-surface px-3 py-2";
const tick = "mt-1 size-4 accent-accent";

export function TextField({
  label,
  help,
  value,
  maxLength,
  multiline,
  onSave,
}: {
  label: string;
  help?: string;
  value: string;
  maxLength: number;
  multiline?: boolean;
  onSave: (value: string) => void;
}) {
  const id = useId();
  const helpId = `${id}help`;
  const describedBy = help === undefined ? undefined : helpId;
  const save = (text: string) => {
    const trimmed = text.trim();
    if (trimmed !== value) {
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
          aria-describedby={describedBy}
          className={box}
          onBlur={(event) => save(event.currentTarget.value)}
        />
      ) : (
        <input
          key={value}
          id={id}
          type="text"
          defaultValue={value}
          maxLength={maxLength}
          aria-describedby={describedBy}
          className={box}
          onBlur={(event) => save(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.currentTarget.blur();
            }
          }}
        />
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
          <div key={option.value} className="grid grid-cols-[auto_1fr] gap-x-2">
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
  help?: string;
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
        aria-describedby={help === undefined ? undefined : helpId}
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
  help?: string;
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
        <label key={option.value} className="flex gap-2">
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
