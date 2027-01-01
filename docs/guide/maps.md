# Maps: how much you can put on one

Waystone's maps are meant to be drawn by hand and filled in as your campaign grows. This page
explains how big a map can get, what happens as it fills up, and how to keep a busy map quick to
work with.

## The short version

- **A typical map is no problem.** A region, a city or a dungeon level with a few hundred drawn
  shapes and a few dozen pins opens instantly, zooms smoothly and saves the moment you make a
  change.
- **Very busy maps get slower.** As a single map approaches its limits, it takes a few seconds to
  open, zooming becomes jerky, and each change can take several seconds to save.
- **The fix is more maps, not bigger ones.** Waystone is built for maps inside maps: a region map
  can hold its cities, and each city map its important buildings. Each of those maps stays light.

## What counts towards a map's size

Everything you add to a map is part of it:

| On the map | Examples |
|---|---|
| **Brush strokes** | land, water, forest, hills, swamp, roads, rivers, walls |
| **Shapes and stamps** | buildings, trees, towers, castles, caves, bridges, waves… |
| **Pins** | places, NPCs, encounters, quests |
| **Labels** | names written on the map |
| **Areas** | kingdoms, districts, a faction's territory |

Long brush strokes count more than short ones: a coastline painted in one long sweep holds many
more points than a quick dab of forest.

An uploaded picture works differently. However large the image, Waystone shows a smaller copy
when you're zoomed out and the full picture only when you zoom in, so a big picture doesn't slow
the map down. What you draw or place on top of it still counts.

## The limits of a single map

Waystone stops you before a map gets too big to handle:

| On one map | Up to |
|---|---|
| Drawn shapes (strokes, buildings and stamps together) | 5,000 |
| Pins | 500 |
| Labels | 500 |
| Areas | 200 |

There is also an overall size limit, which a map full of very long brush strokes can reach before
5,000 shapes. If a change would take a map past a limit, it isn't saved, and Waystone tells you so.

## What to expect as a map fills up

Measured on an ordinary computer, the busiest map Waystone allows (close to every limit above, with
long brush strokes) behaves like this, compared with a typical map:

| | A typical map | A map at its limits |
|---|---|---|
| Opening it | about a second | 2 to 3 seconds |
| Dragging it around | smooth | smooth |
| Zooming in and out | smooth | noticeably jerky |
| Saving a change (a new pin, a moved label…) | instant | about 5 seconds |

Panning stays smooth however busy the map is. Zooming and saving are what slow down, and they slow
down gradually: a map halfway to its limits is already much quicker than the table's right-hand
column.

## Keeping busy maps quick

**Split big areas into their own maps.** Rather than drawing every street of a city on the region
map, give the city its own map and place it on the region map (**Edit pins and labels › Place a
map**). Zoom into the region and the city's map takes over, with its own pins and details, while
the region map stays light. The same works for a castle inside a city, or the floors of a tower.

**Paint large areas with a wider brush.** One broad stroke of forest covers more ground, with fewer
points, than many thin ones. Turn up **Size** for big areas and save fine brushes for details.

**Use stamps for detail.** A tree, mountain or wave stamp is a single shape, however detailed it
looks. A forest of stamps is lighter than a forest painted stroke by stroke.

**Draw rooms, not walls, for buildings and dungeons.** A room (square, round, octagonal or
hexagonal) is one shape with its floor and its walls, however big it is, and rooms drawn side by
side share their walls. A whole inn or a dungeon level of rooms, doors and furniture is usually a
few hundred shapes, well within a map's limits. Give each floor of a building, or each level of a
dungeon, its own map.

**Put notes in pins, not in labels.** A pin can hold a note and link to a place or NPC, and it only
shows its details when you open it. Many labels covering a map are harder to read and add to its
size.

**Trace a picture instead of redrawing it.** If you already have a map image, upload it and use
**Draw over it** to add just what you need, rather than redrawing the whole thing.

## Do changes to Waystone change my maps?

Waystone stores *what* you drew and *where*, not a picture of it. If a future version redraws a
stamp or a brush to look better, your maps show the new look the next time you open them, with
nothing to convert. An uploaded picture always stays exactly as you uploaded it.
