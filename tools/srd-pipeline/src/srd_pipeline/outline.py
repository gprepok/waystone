"""Headings → a tree of sections, using heading font sizes (larger = higher level).

SRD 5.2.1 sizes: 26 chapter, 18 class / major section, 14 section, 12 feature or entry.
Headings that wrap ("Barbarian Subclass:" / "Path of the Berserker") are joined.
"""

from collections.abc import Iterator
from dataclasses import dataclass, field

from .layout import Line

MIN_HEADING_SIZE = 12.0


@dataclass
class Node:
    title: str
    size: float
    page: int
    body: list[Line] = field(default_factory=list)  # lines before the first child heading
    children: list["Node"] = field(default_factory=list)

    def walk(self) -> Iterator["Node"]:
        yield self
        for child in self.children:
            yield from child.walk()

    def child(self, title: str) -> "Node":
        return next(c for c in self.children if c.title == title)


def is_heading(line: Line) -> bool:
    """A line set entirely in bold GillSans of at least 12 pt (not small-caps sidebar titles)."""
    return all(
        sp.family == "GillSans" and sp.bold and "-SC" not in sp.font and sp.size >= MIN_HEADING_SIZE
        for sp in line.spans
    )


def build_outline(lines: list[Line]) -> Node:
    root = Node("", 1000.0, lines[0].page if lines else 0)
    stack = [root]
    i = 0
    while i < len(lines):
        line = lines[i]
        if not is_heading(line):
            stack[-1].body.append(line)
            i += 1
            continue
        title, size = line.text, line.first.size
        # Join a wrapped heading: next line is a heading of the same size directly below.
        while (
            i + 1 < len(lines)
            and is_heading(lines[i + 1])
            and lines[i + 1].first.size == size
            and lines[i + 1].column == line.column
            and 0 < lines[i + 1].baseline - lines[i].baseline < size * 1.3
        ):
            i += 1
            title = f"{title} {lines[i].text}"
        while stack[-1].size <= size:
            stack.pop()
        node = Node(title, size, line.page)
        stack[-1].children.append(node)
        stack.append(node)
        i += 1
    return root
