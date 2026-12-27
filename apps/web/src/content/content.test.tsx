import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { srdEntries as entries, srdKinds as kinds } from "../test/srdPack";
import type { ContentEntry, IndexEntry } from "./api";
import { CATEGORIES } from "./categories";
import { buildSearchIndex, crValue, normalise, score, search } from "./search";
import { EntryView } from "./views/EntryView";
import { LinksProvider, buildLinks } from "./views/parts";

// Views link entries with the router's <Link>; a plain anchor is enough here.
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, params }: { children: ReactNode; params: { kind: string; slug: string } }) => (
    <a href={`/compendium/${params.kind}/${params.slug}`}>{children}</a>
  ),
}));

const index: IndexEntry[] = kinds.flatMap((kind) =>
  entries(kind).map((e) => ({ key: e.key, kind, name: e.name, pack: "srd-5.2" })),
);

describe("search", () => {
  it("ignores case, accents and apostrophes", () => {
    expect(normalise("Alchemist’s Supplies")).toBe("alchemists supplies");
    expect(score("alchemists supplies", "alchemist")).toBeGreaterThan(0);
  });

  it("ranks exact, then prefix, then word matches", () => {
    const s = buildSearchIndex(index);
    const names = search(s, "fireball").map((e) => e.name);
    expect(names[0]).toBe("Fireball");
    expect(names.slice(1).sort()).toEqual(["Delayed Blast Fireball", "Necklace of Fireballs", "Wand of Fireballs"]);
    expect(search(s, "red drag", 1)[0]?.name).toMatch(/Red Dragon/);
  });

  it("orders challenge ratings numerically", () => {
    expect(["1", "1/8", "1/2", "10"].sort((a, b) => crValue(a) - crValue(b))).toEqual(["1/8", "1/2", "1", "10"]);
  });
});

describe("compendium views", () => {
  it("has a category for every kind in the pack", () => {
    for (const kind of kinds) expect(CATEGORIES.map((c) => c.kind)).toContain(kind);
  });

  it.each(kinds)("renders every entry of %s", (kind) => {
    for (const entry of entries(kind)) {
      const { container, unmount } = render(
        <LinksProvider index={index}>
          <EntryView kind={kind} entry={entry} />
        </LinksProvider>,
      );
      expect(container.textContent?.length, entry.key).toBeGreaterThan(0);
      unmount();
    }
  }, 20_000); // hundreds of stat blocks, slow when the suite runs in parallel

  it("links italic spell names to their entries", () => {
    const dragon = entries("monsters").find((m) => m.name === "Adult Red Dragon");
    const { container } = render(
      <LinksProvider index={index}>
        <EntryView kind="monsters" entry={dragon as ContentEntry} />
      </LinksProvider>,
    );
    expect(container.querySelector('a[href="/compendium/spells/fireball"]')).toHaveTextContent("Fireball");
  });

  it("prefers spells when names collide", () => {
    const links = buildLinks(index);
    expect(links.byName("fireball")?.kind).toBe("spells");
    expect(links.byName("Poisoned")?.kind).toBe("rules");
  });
});
