import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { CheckboxGroupField, ChoiceField, TextField } from "./fields";

afterEach(cleanup);

function renderName(props: Partial<ComponentProps<typeof TextField>> = {}) {
  const onSave = vi.fn();
  render(<TextField label="Your name" value="Lena" maxLength={60} onSave={onSave} {...props} />);
  return { onSave, field: screen.getByRole("textbox", { name: "Your name" }) };
}

describe("TextField", () => {
  test("saves the trimmed text on blur", async () => {
    const { onSave, field } = renderName();

    await userEvent.clear(field);
    await userEvent.type(field, "  Mia ");
    expect(onSave).not.toHaveBeenCalled();
    await userEvent.tab();

    expect(onSave).toHaveBeenCalledExactlyOnceWith("Mia");
  });

  test("skips the save when only spaces changed", async () => {
    const { onSave, field } = renderName();

    await userEvent.type(field, "  ");
    await userEvent.tab();

    expect(onSave).not.toHaveBeenCalled();
    expect(field).toHaveProperty("value", "Lena");
  });

  test("Enter saves a single-line field", async () => {
    const { onSave, field } = renderName();

    await userEvent.clear(field);
    await userEvent.type(field, "Mia{Enter}");

    expect(onSave).toHaveBeenCalledExactlyOnceWith("Mia");
  });

  test("Enter that confirms a composed word stays in the field", async () => {
    const { field } = renderName();

    await userEvent.click(field);
    fireEvent.keyDown(field, { key: "Enter", isComposing: true });

    expect(document.activeElement).toBe(field);
  });

  test("describes a multiline field with its help", () => {
    renderName({ help: "Work, family, hobbies.", multiline: true });

    expect(
      screen.queryByRole("textbox", { name: "Your name", description: "Work, family, hobbies." }),
    ).not.toBeNull();
  });

  test("won't save a blank required field and says why", async () => {
    const { onSave, field } = renderName({ emptyMessage: "Give it a name." });

    await userEvent.clear(field);
    await userEvent.tab();

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("Give it a name.");
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(field).toBe(screen.getByRole("textbox", { description: "Give it a name." }));

    await userEvent.type(field, "Sam");
    await userEvent.tab();

    expect(onSave).toHaveBeenCalledExactlyOnceWith("Sam");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

test("ChoiceField hands back a numeric option as a number", async () => {
  const onChange = vi.fn();
  render(
    <ChoiceField
      legend="Conversation length"
      help="You can end early."
      options={[
        { value: 5, label: "5 minutes" },
        { value: 10, label: "10 minutes", hint: "Long enough to warm up" },
      ]}
      value={5}
      onChange={onChange}
    />,
  );
  const length = within(
    screen.getByRole("group", { name: "Conversation length", description: "You can end early." }),
  );

  await userEvent.click(
    length.getByRole("radio", { name: "10 minutes", description: "Long enough to warm up" }),
  );

  expect(onChange).toHaveBeenCalledExactlyOnceWith(10);
});

test("CheckboxGroupField keeps the options' order, not the ticking order", async () => {
  const onChange = vi.fn();
  const goals = (values: ("everyday" | "work" | "travel")[]) => (
    <CheckboxGroupField
      legend="Goals"
      help="Topics follow them."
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
