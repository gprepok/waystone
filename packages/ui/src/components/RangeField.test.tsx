import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { RangeField } from "./RangeField";

function Field({ onChange, step }: { onChange: (n: number) => void; step?: number }) {
  const [value, setValue] = useState(60);
  return (
    <RangeField
      label="Size"
      unit="px"
      min={2}
      max={400}
      {...(step ? { step } : {})}
      value={value}
      onChange={(n) => {
        setValue(n);
        onChange(n);
      }}
    />
  );
}

describe("RangeField", () => {
  it("is a slider and a number box for the same value", () => {
    const onChange = vi.fn();
    render(<Field onChange={onChange} />);
    const slider = screen.getByRole("slider", { name: "Size" });
    const box = screen.getByRole("spinbutton", { name: "Size (px)" });
    expect(box).toHaveValue(60);

    fireEvent.change(slider, { target: { value: "120" } });
    expect(box).toHaveValue(120);

    fireEvent.change(box, { target: { value: "75" } });
    expect(onChange).toHaveBeenLastCalledWith(75);
    expect(slider).toHaveValue("75");
  });

  it("keeps typing until it's done, then brings the number within range", () => {
    const onChange = vi.fn();
    render(<Field onChange={onChange} />);
    const box = screen.getByRole("spinbutton", { name: "Size (px)" });

    // Too big while typing: not applied yet.
    fireEvent.change(box, { target: { value: "900" } });
    expect(onChange).not.toHaveBeenCalled();
    expect(box).toHaveValue(900);
    // Enter (or leaving the box) brings it to the largest size.
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onChange).toHaveBeenLastCalledWith(400);
    expect(box).toHaveValue(400);

    fireEvent.change(box, { target: { value: "1" } });
    fireEvent.blur(box);
    expect(onChange).toHaveBeenLastCalledWith(2);

    // Emptied and left: back to the value it had.
    fireEvent.change(box, { target: { value: "" } });
    fireEvent.blur(box);
    expect(box).toHaveValue(2);
  });

  it("rounds to its step", () => {
    const onChange = vi.fn();
    render(<Field onChange={onChange} step={0.5} />);
    const box = screen.getByRole("spinbutton", { name: "Size (px)" });
    fireEvent.change(box, { target: { value: "12.3" } });
    expect(onChange).toHaveBeenLastCalledWith(12.5);
  });
});
