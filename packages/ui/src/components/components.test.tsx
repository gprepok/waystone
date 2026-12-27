import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./Button";
import { Checkbox } from "./Checkbox";
import { Select } from "./Select";
import { TextArea } from "./TextArea";
import { TextField } from "./TextField";

describe("Button", () => {
  it("defaults to type=button so it never submits forms by accident", () => {
    render(<Button>Roll</Button>);
    expect(screen.getByRole("button", { name: "Roll" })).toHaveAttribute("type", "button");
  });

  it("forwards clicks and disabled state", () => {
    const onClick = vi.fn();
    render(
      <Button onClick={onClick} disabled>
        Save
      </Button>,
    );
    screen.getByRole("button", { name: "Save" }).click();
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("TextField", () => {
  it("labels the input and describes it with the hint", () => {
    render(<TextField id="name" label="Character name" hint="Shown to players" />);
    const input = screen.getByLabelText("Character name");
    expect(input).toHaveAccessibleDescription("Shown to players");
    expect(input).not.toHaveAttribute("aria-invalid");
  });

  it("marks errors as invalid and announces them instead of the hint", () => {
    render(<TextField id="lvl" label="Level" hint="1 to 20" error="Must be between 1 and 20." />);
    const input = screen.getByLabelText("Level");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Must be between 1 and 20.");
  });
});

describe("form fields", () => {
  it("labels text areas, selects and checkboxes", () => {
    render(
      <>
        <TextArea label="Summary" hint="Shown on cards" />
        <Select label="Status" options={[{ value: "active", label: "Active" }]} />
        <Checkbox label="Players can see this" hint="Published to players" />
      </>,
    );
    expect(screen.getByLabelText("Summary")).toHaveAccessibleDescription("Shown on cards");
    expect(screen.getByLabelText("Status")).toHaveValue("active");
    const checkbox = screen.getByLabelText("Players can see this");
    expect(checkbox).toHaveAccessibleDescription("Published to players");
    checkbox.click();
    expect(checkbox).toBeChecked();
  });
});
