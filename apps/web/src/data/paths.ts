/**
 * Where documents live in a library (PLANNING.md §6.2). Folder names are `<slug>-<id>`: the slug
 * only makes folders readable and is never updated on rename; the id inside the file is what counts.
 */

export const WORLDS_DIR = "worlds";
export const WORLD_FILE = /^worlds\/[^/]+\/world\.json$/;
export const CAMPAIGN_FILE = /^worlds\/[^/]+\/campaigns\/[^/]+\/campaign\.json$/;

// Short: folder names add up, and Windows tools struggle with paths over 260 characters (#13).
const SLUG_MAX = 24;

/** A file-name-safe, lowercase ASCII slug of `name` (or `fallback` if nothing is left). */
export function slugify(name: string, fallback: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // strip accents: "Faerûn" -> "faerun"
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, SLUG_MAX)
    .replace(/^-+|-+$/g, "");
  return slug || fallback;
}

/** The world folder a document lives in: `worlds/<world>`. */
export const worldFolder = (documentPath: string) => documentPath.split("/").slice(0, 2).join("/");

export function worldPath(name: string, id: string): string {
  return `${WORLDS_DIR}/${slugify(name, "world")}-${id}/world.json`;
}

/** The campaign folder sits inside its world's folder. */
export function campaignPath(worldFilePath: string, name: string, id: string): string {
  const worldDir = worldFilePath.slice(0, worldFilePath.lastIndexOf("/"));
  return `${worldDir}/campaigns/${slugify(name, "campaign")}-${id}/campaign.json`;
}
