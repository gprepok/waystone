"""Rules and guidance text as `dnd5e.reference` entries: one per top-level section of a chapter,
Markdown with its sub-headings (##, ###…) and tables. Parts extracted as structured content
elsewhere (spell descriptions, items, stat blocks…) are skipped so nothing appears twice.
"""

from typing import Any

from .blocks import to_blocks
from .outline import Node
from .spells import slug
from .text import Dehyphenator


def section_markdown(
    node: Node, dehyph: Dehyphenator, depth: int = 2, skip: frozenset[str] = frozenset()
) -> str:
    parts = []
    if node.body:
        blocks = to_blocks(node.body, dehyph)
        if blocks.skipped or blocks.raw_blocks:  # never publish rules text with lines missing
            raise ValueError(f"{node.title} (p{node.page}): text that couldn't be placed")
        parts.append("\n\n".join(blocks.blocks))
    for child in node.children:
        # Stat blocks (14.77 pt titles) are structured content (spell/item statBlocks).
        if child.title in skip or abs(child.size - 14.77) < 0.1:
            continue
        parts.append(f"{'#' * min(depth, 6)} {child.title}")
        parts.append(section_markdown(child, dehyph, depth + 1, skip))
    return "\n\n".join(p for p in parts if p)


def references(
    chapter: Node,
    dehyph: Dehyphenator,
    pack: str,
    *,
    skip: frozenset[str] = frozenset(),
    sections: list[Node] | None = None,
) -> list[dict[str, Any]]:
    """One reference per section (default: the chapter's top-level sections), skipping any
    section or sub-section whose title is in `skip`."""
    out = []
    for node in sections if sections is not None else chapter.children:
        if node.title in skip:
            continue
        text = section_markdown(node, dehyph, 2, skip)
        if not text:
            continue
        out.append(
            {
                "kind": "dnd5e.reference",
                "schemaVersion": 1,
                "key": f"{pack}:reference:{slug(chapter.title)}--{slug(node.title)}",
                "name": node.title,
                "chapter": chapter.title,
                "description": text,
                "source": {"pack": pack, "page": node.page},
            }
        )
    return out
