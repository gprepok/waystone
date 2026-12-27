import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Markdown, parseMarkdown } from "./Markdown";

describe("parseMarkdown", () => {
  it("splits paragraphs, headings, lists and tables", () => {
    const blocks = parseMarkdown(
      "First line\nsecond line\n\n## Draconic Ancestors\n\n- one\n\n- two\nAfter\n\n| A | B |\n| --- | --- |\n| 1 | 2 |",
    );
    expect(blocks).toEqual([
      { type: "paragraph", lines: ["First line", "second line"] },
      { type: "heading", level: 2, text: "Draconic Ancestors" },
      { type: "list", items: ["one", "two"] },
      { type: "paragraph", lines: ["After"] },
      { type: "table", header: ["A", "B"], rows: [["1", "2"]] },
    ]);
  });
});

describe("Markdown", () => {
  it("renders inline emphasis", () => {
    const { container } = render(
      <Markdown text="***Initiative Proficiency.*** Add **PB** to *Initiative* rolls; Fast* terrain." />,
    );
    expect(container.querySelector("strong em")).toHaveTextContent("Initiative Proficiency.");
    expect(screen.getByText("PB").tagName).toBe("STRONG");
    expect(screen.getByText("Initiative").tagName).toBe("EM");
    expect(container).toHaveTextContent("Fast* terrain."); // a lone asterisk stays as text
  });

  it("renders tables with a header row", () => {
    render(<Markdown text={"| d4 | Result |\n| --- | --- |\n| 1 | *Sleep* |"} />);
    expect(screen.getByRole("columnheader", { name: "Result" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Sleep" })).toBeInTheDocument();
  });

  it("lets the caller render emphasis (e.g. as links)", () => {
    render(<Markdown text="Cast *Fireball* now." renderEmphasis={(t) => <a href={`#${t}`}>{t}</a>} />);
    expect(screen.getByRole("link", { name: "Fireball" })).toHaveAttribute("href", "#Fireball");
  });

  it("never interprets HTML", () => {
    const { container } = render(<Markdown text="<img src=x onerror=alert(1)> **ok**" />);
    expect(container.querySelector("img")).toBeNull();
    expect(container).toHaveTextContent("<img src=x onerror=alert(1)> ok");
  });

  it("renders mentions through the caller, or as their label", () => {
    const text = "Ask @[Captain Vex](npc:01ARYZ6S41041061050R3GG28A) at the *docks*.";
    const { container, rerender } = render(<Markdown text={text} />);
    expect(container).toHaveTextContent("Ask Captain Vex at the docks.");
    rerender(<Markdown text={text} renderMention={(m) => <a href={`/${m.kind}/${m.id}`}>{m.label}</a>} />);
    expect(screen.getByRole("link", { name: "Captain Vex" })).toHaveAttribute("href", "/npc/01ARYZ6S41041061050R3GG28A");
  });
});
