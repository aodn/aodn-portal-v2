import { useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { Box, IconButton } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import { Map as MapboxMap, Marker } from "mapbox-gl";
import type MapboxDraw from "@mapbox/mapbox-gl-draw";
import type { Feature, Polygon, MultiPolygon, Point } from "geojson";
import { DRAW_SELECTION_SYMBOLOGY } from "../../constants";

type SelectionFeature = Feature<Polygon | MultiPolygon | Point>;

interface Props {
  map: MapboxMap;
  draw: MapboxDraw;
  feature: SelectionFeature;
  number: number;
  onRemove: (id: string) => void;
  // Word used in the badge labels, e.g. "Selection 1" or "Point 1"
  label?: string;
}

// A point badge sits on the right of the pin head
const POINT_BADGE_OFFSET: [number, number] = [
  DRAW_SELECTION_SYMBOLOGY.POINT.HEIGHT / 2,
  -DRAW_SELECTION_SYMBOLOGY.POINT.HEIGHT * 0.7,
];
const BOX_BADGE_OFFSET: [number, number] = [0, -4];

function getCorner(feature: SelectionFeature): [number, number] {
  if (feature.geometry.type === "Point") {
    const [lon, lat] = feature.geometry.coordinates;
    return [lon, lat];
  }
  const rings =
    feature.geometry.type === "Polygon"
      ? feature.geometry.coordinates
      : feature.geometry.coordinates.flat();
  const points = rings.flat();
  // The easternmost of the northern vertices is the box's top-right corner.
  const corner = points.reduce((best, point) =>
    point[1] > best[1] || (point[1] === best[1] && point[0] > best[0])
      ? point
      : best
  );
  return [corner[0], corner[1]];
}

export default function SelectionMarker({
  map,
  draw,
  feature,
  number,
  onRemove,
  label = "Selection",
}: Props) {
  const isPoint = feature.geometry.type === "Point";
  const element = useMemo(() => document.createElement("div"), []);
  const marker = useMemo(
    () =>
      new Marker({
        element,
        anchor: isPoint ? "left" : "bottom-right",
        offset: isPoint ? POINT_BADGE_OFFSET : BOX_BADGE_OFFSET,
      }),
    [element, isPoint]
  );

  useEffect(() => {
    // Stop native events before they reach Mapbox Draw's map listeners.
    const stop = (event: Event) => event.stopPropagation();
    const events = [
      "mousedown",
      "mouseup",
      "click",
      "dblclick",
      "touchstart",
      "touchend",
      "pointerdown",
      "keydown",
    ];
    events.forEach((event) => element.addEventListener(event, stop));
    marker.setLngLat(getCorner(feature)).addTo(map);
    return () => {
      events.forEach((event) => element.removeEventListener(event, stop));
      marker.remove();
    };
    // Position is updated separately without remounting the marker.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, marker, element]);

  useEffect(() => {
    const updatePosition = () => {
      const current = draw.get(String(feature.id));
      if (
        current &&
        (current.geometry.type === "Polygon" ||
          current.geometry.type === "MultiPolygon" ||
          current.geometry.type === "Point")
      ) {
        marker.setLngLat(getCorner(current as SelectionFeature));
      }
    };
    marker.setLngLat(getCorner(feature));
    // Draw updates its geometry throughout dragging, but draw.update only fires
    // on release. Move the marker directly on each Draw render, without syncing
    // download conditions or re-rendering the React tree on every frame.
    map.on("draw.render", updatePosition);
    return () => {
      map.off("draw.render", updatePosition);
    };
  }, [map, draw, marker, feature]);

  return createPortal(
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        bgcolor: DRAW_SELECTION_SYMBOLOGY.BADGE_COLOR,
        color: "common.white",
        border: 1,
        borderColor: "divider",
        borderRadius: 1,
        boxShadow: 2,
        pl: 1,
        fontFamily: "inherit",
        fontWeight: 600,
      }}
    >
      <span aria-label={`${label} ${number}`}>{number}</span>
      <IconButton
        size="small"
        color="inherit"
        aria-label={`Remove ${label.toLowerCase()} ${number}`}
        title={`Remove ${label.toLowerCase()} ${number}`}
        onClick={(event) => {
          event.stopPropagation();
          onRemove(String(feature.id));
        }}
      >
        <CloseIcon fontSize="small" />
      </IconButton>
    </Box>,
    element
  );
}
