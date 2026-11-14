import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { CheckboxGroupField, ChoiceField, SelectField, SwitchField, TextField } from "./fields";

afterEach(cleanup);

function renderName() {
  const onSave = vi.fn();
  render(<TextField label="Your name" value="Lena" maxLength={60} onSave={onSave} />);
  return { onSave, field: screen.getByRole("textbox", { name: "Your name" }) };
}

test("saves the trimmed text once the field loses focus", async () => {
  const { onSave, field } = renderName();

  await userEvent.clear(field);
  await userEvent.type(field, "  Mia ");
  expect(onSave).not.toHaveBeenCalled();

  await userEvent.tab();
  expect(onSave).toHaveBeenCalledExactlyOnceWith("Mia");
});

test("saves nothing when the text is left as it was and drops the spaces around it", async () => {
  const { onSave, field } = renderName();

  await userEvent.click(field);
  await userEvent.tab();
  await userEvent.clear(field);
  await userEvent.type(field, " Lena  ");
  await userEvent.tab();

  expect(onSave).not.toHaveBeenCalled();
  expect(field).toHaveProperty("value", "Lena");
});

test("saves when Enter is pressed in a single-line field", async () => {
  const { onSave, field } = renderName();

  await userEvent.clear(field);
  await userEvent.type(field, "Mia{Enter}");

  expect(onSave).toHaveBeenCalledExactlyOnceWith("Mia");
});

test("stays in the field when Enter only confirms a composed word", async () => {
  const { field } = renderName();

  await userEvent.click(field);
  fireEvent.keyDown(field, { key: "Enter", isComposing: true });

  expect(document.activeElement).toBe(field);
});

test("describes a field with its help text", () => {
  render(
    <TextField
      label="About you"
      help="Work, family, hobbies, plans."
      value=""
      maxLength={1000}
      multiline
      onSave={vi.fn()}
    />,
  );

  expect(
    screen.queryByRole("textbox", {
      name: "About you",
      description: "Work, family, hobbies, plans.",
    }),
  ).not.toBeNull();
});

test("tells the browser what it may fill the field with", () => {
  render(
    <TextField
      label="Your name"
      value=""
      maxLength={60}
      autoComplete="given-name"
      onSave={vi.fn()}
    />,
  );

  expect(screen.getByRole("textbox", { name: "Your name" }).getAttribute("autocomplete")).toBe(
    "given-name",
  );
});

test("saves nothing and says why while a required field is left blank", async () => {
  const onSave = vi.fn();
  render(
    <TextField
      label="Your partner's name"
      value="Alex"
      maxLength={40}
      emptyMessage="Your partner needs a name."
      onSave={onSave}
    />,
  );
  const field = screen.getByRole("textbox", { name: "Your partner's name" });

  await userEvent.clear(field);
  await userEvent.tab();

  expect(onSave).not.toHaveBeenCalled();
  expect(screen.getByRole("alert").textContent).toBe("Your partner needs a name.");
  expect(field.getAttribute("aria-invalid")).toBe("true");
  expect(
    screen.queryByRole("textbox", {
      name: "Your partner's name",
      description: "Your partner needs a name.",
    }),
  ).not.toBeNull();

  await userEvent.type(field, "Sam");
  await userEvent.tab();

  expect(onSave).toHaveBeenCalledExactlyOnceWith("Sam");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("hands back a numeric option as a number", async () => {
  const onChange = vi.fn();
  render(
    <ChoiceField
      legend="Conversation length"
      help="You can end a conversation early."
      options={[
        { value: 5, label: "5 minutes" },
        { value: 10, label: "10 minutes", hint: "Long enough to warm up" },
      ]}
      value={5}
      onChange={onChange}
    />,
  );
  const length = within(
    screen.getByRole("group", {
      name: "Conversation length",
      description: "You can end a conversation early.",
    }),
  );

  await userEvent.click(
    length.getByRole("radio", { name: "10 minutes", description: "Long enough to warm up" }),
  );

  expect(onChange).toHaveBeenCalledExactlyOnceWith(10);
});

test("hands back the value of the chosen option", async () => {
  const onChange = vi.fn();
  render(
    <SelectField
      label="Language"
      help="The language you practise."
      options={[
        { value: "en", label: "English" },
        { value: "es", label: "Spanish" },
      ]}
      value="en"
      onChange={onChange}
    />,
  );

  await userEvent.selectOptions(
    screen.getByRole("combobox", { name: "Language", description: "The language you practise." }),
    "Spanish",
  );

  expect(onChange).toHaveBeenCalledExactlyOnceWith("es");
});

test("hands back the ticked options in their own order, not the order they were ticked in", async () => {
  const onChange = vi.fn();
  const goals = (values: ("everyday" | "work" | "travel")[]) => (
    <CheckboxGroupField
      legend="What you're practising for"
      help="Your partner picks topics to match."
      options={[
        { value: "everyday", label: "Everyday life" },
        { value: "work", label: "Work" },
        { value: "travel", label: "Travel" },
      ]}
      values={values}
      onChange={onChange}
    />
  );
  const { rerender } = render(goals([]));

  await userEvent.click(screen.getByRole("checkbox", { name: "Travel" }));
  rerender(goals(["travel"]));
  await userEvent.click(screen.getByRole("checkbox", { name: "Everyday life" }));

  expect(onChange).toHaveBeenLastCalledWith(["everyday", "travel"]);
});

test("hands back the opposite state when a switch is clicked", async () => {
  const onChange = vi.fn();
  render(
    <SwitchField
      label="Memory"
      help="Your partner remembers what you share."
      checked
      onChange={onChange}
    />,
  );

  await userEvent.click(
    screen.getByRole("switch", {
      name: "Memory",
      description: "Your partner remembers what you share.",
      checked: true,
    }),
  );

  expect(onChange).toHaveBeenCalledExactlyOnceWith(false);
});
