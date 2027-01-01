import type { WorldMap } from "../../data/maps";
import { storage } from "../../storage";
import { DrawingView } from "./drawing";
import { copyFor } from "./MapViewer";

/**
 * What a map shows (PLANNING.md Phase 3b, M5): its picture, its drawing, or a drawing traced over
 * its picture, filling a box of the map's shape. `shownWidth`: how many device pixels wide it is
 * on screen, to load a copy of the picture that's sharp enough. `asPlayers` leaves out DM-only shapes.
 */
export function MapSurface({ map, shownWidth, opacity = 1, asPlayers = false }: { map: WorldMap; shownWidth: number; opacity?: number; asPlayers?: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-0" style={{ opacity }}>
      {map.picture && <img src={storage.assetUrl(map.picture.asset, copyFor(map.picture, shownWidth))} alt="" draggable={false} className="absolute inset-0 h-full w-full" />}
      {map.drawing && (
        <div className="absolute inset-0">
          <DrawingView drawing={map.drawing} asPlayers={asPlayers} />
        </div>
      )}
    </div>
  );
}
