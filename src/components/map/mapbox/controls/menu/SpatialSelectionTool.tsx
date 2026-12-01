import React, {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Polygon, Feature, MultiPolygon, Point } from "geojson";
import MapboxDraw from "@mapbox/mapbox-gl-draw";

import "mapbox-gl/dist/mapbox-gl.css";
import "@mapbox/mapbox-gl-draw/dist/mapbox-gl-draw.css";

import { Box, IconButton } from "@mui/material";
import DrawRectangle from "./DrawRectangle";
import DrawPolygon from "./DrawPolygon";
import DirectSelect from "./DirectSelect";
import drawStyles from "./drawStyles";
import SelectionMarker from "./SelectionMarker";
import { addMissingPointPinImage } from "./pointPinImage";
import { ControlProps } from "./Definition";
import { BboxSelectionIcon } from "@/assets/icons/map/bbox_selection";
import { switcherIconButtonSx } from "./MenuControl";
import MenuHintTooltip from "./MenuHintTooltip";
import { BboxTooltipIcon } from "@/assets/icons/map/tooltip_bbox";
import MenuTooltip from "./MenuTooltip";
import { PolygonSelectionTooltipIcon } from "@/assets/icons/map/tooltip_polygon_selection";
import { PolygonSelectionIcon } from "@/assets/icons/map/polygon_selection";
import { PointSelectionIcon } from "@/components/icon/PointSelectionIcon";
import useDrawCursorHint from "../../../../../hooks/useDrawCursorHint";
import { IControl } from "mapbox-gl";
import { isValidSelectionFeature } from "@/utils/GeoJsonUtils";
import { setMapDrawInteractionActive } from "@/utils/MapUtils";

export type SelectionFeature = Feature<Polygon | MultiPolygon | Point>;

interface SpatialSelectionToolProps extends ControlProps {
  onChangeFeatures?: (
    features: SelectionFeature[],
    removeFeature: (id: string) => void
  ) => void;
  features?: SelectionFeature[];
  // Show the point tool. Only download subsetting needs it.
  showPointTool?: boolean;
}

const MENU_ID = "draw-rect-menu-button";
const POLYGON_MENU_ID = "draw-polygon-menu-button";
const POINT_MENU_ID = "draw-point-menu-button";
const DRAW_RECTANGLE_MODE = "draw_rectangle";
const DRAW_POLYGON_MODE = "draw_polygon";
// MapboxDraw's built-in point mode
const DRAW_POINT_MODE = "draw_point";
const DRAWING_MODES = [DRAW_RECTANGLE_MODE, DRAW_POLYGON_MODE, DRAW_POINT_MODE];
type SelectionTool = "bbox" | "polygon" | "point";

const SpatialSelectionTool: React.FC<SpatialSelectionToolProps> = ({
  map,
  onChangeFeatures,
  features = [],
  showPointTool = false,
}) => {
  const [isDrawingMode, setIsDrawingMode] = useState<boolean>(false);
  const [isDirectSelectMode, setIsDirectSelectMode] = useState(false);
  const [activeTool, setActiveTool] = useState<SelectionTool>("bbox");
  const [showTooltip, setShowTooltip] = useState(false);
  const [showPolygonTooltip, setShowPolygonTooltip] = useState(false);
  const [showPointTooltip, setShowPointTooltip] = useState(false);
  const [hasFeatures, setHasFeatures] = useState<boolean>(false);
  const [hasSelectedFeatures, setHasSelectedFeatures] = useState(false);
  const rectangleInteractionRef = useRef(false);
  const activeToolRef = useRef<SelectionTool>("bbox");
  const [selections, setSelections] = useState<SelectionFeature[]>([]);

  const mapDraw = useMemo<MapboxDraw>(
    () =>
      new MapboxDraw({
        displayControlsDefault: false,
        controls: {
          trash: false, // Disable the default trash, handle it ourselves
        },
        defaultMode: "simple_select",
        styles: drawStyles,
        // Pass selectionType to the styles as user_selectionType
        userProperties: true,
        modes: {
          ...MapboxDraw.modes,
          direct_select: DirectSelect,
          draw_rectangle: DrawRectangle,
          draw_polygon: DrawPolygon,
        },
      }),
    []
  );

  const disableDrawingMode = useCallback(() => {
    mapDraw.changeMode("simple_select");
    rectangleInteractionRef.current = false;
    setMapDrawInteractionActive(map, false);
    setIsDrawingMode(false);
  }, [map, mapDraw]);

  const handleIconClick = useCallback(() => {
    if (mapDraw.getMode() === DRAW_RECTANGLE_MODE) {
      disableDrawingMode();
      setShowTooltip(false);
    } else {
      // Suppress data-layer popups immediately (PMTiles hover etc.)
      setMapDrawInteractionActive(map, true);
      rectangleInteractionRef.current = true;
      mapDraw.changeMode(DRAW_RECTANGLE_MODE);
      setShowTooltip(true);
    }
    setActiveTool("bbox");
    activeToolRef.current = "bbox";
    setShowPolygonTooltip(false);
    setShowPointTooltip(false);
  }, [disableDrawingMode, map, mapDraw]);

  const handleCloseTooltip = useCallback(() => {
    setShowTooltip(false);
  }, []);

  const handlePolygonClick = useCallback(() => {
    if (mapDraw.getMode() === DRAW_POLYGON_MODE) {
      disableDrawingMode();
      setShowPolygonTooltip(false);
    } else {
      setMapDrawInteractionActive(map, true);
      rectangleInteractionRef.current = false;
      mapDraw.changeMode(DRAW_POLYGON_MODE);
      setShowPolygonTooltip(true);
    }
    setActiveTool("polygon");
    activeToolRef.current = "polygon";
    setShowTooltip(false);
    setShowPointTooltip(false);
  }, [disableDrawingMode, map, mapDraw]);

  const handleClosePolygonTooltip = useCallback(() => {
    setShowPolygonTooltip(false);
  }, []);

  const handlePointClick = useCallback(() => {
    if (mapDraw.getMode() === DRAW_POINT_MODE) {
      disableDrawingMode();
      setShowPointTooltip(false);
    } else {
      setMapDrawInteractionActive(map, true);
      rectangleInteractionRef.current = false;
      mapDraw.changeMode(DRAW_POINT_MODE);
      setShowPointTooltip(true);
    }
    setActiveTool("point");
    activeToolRef.current = "point";
    setShowTooltip(false);
    setShowPolygonTooltip(false);
  }, [disableDrawingMode, map, mapDraw]);

  const handleClosePointTooltip = useCallback(() => {
    setShowPointTooltip(false);
  }, []);

  // Pass map features to the caller via onChangeFeatures
  const syncMapFeaturesToContext = useCallback(
    (mapDraw: MapboxDraw) => {
      const features = mapDraw
        .getAll()
        .features.filter(isValidSelectionFeature) as SelectionFeature[];

      setSelections(features);
      setHasFeatures(features.length > 0);

      const removeFeature = (id: string) => {
        try {
          mapDraw.delete(id);
        } catch (error) {
          // Ok to ignore the error as this happens when user try to delete a download condition when map is off
          console.warn(
            "Failed to delete feature from map, but ok to ignore:",
            error
          );
        }
      };

      if (onChangeFeatures) {
        onChangeFeatures(features, removeFeature);
      }
    },
    [onChangeFeatures]
  );

  const removeSelection = useCallback(
    (id: string) => {
      mapDraw.delete(id);
      syncMapFeaturesToContext(mapDraw);
    },
    [mapDraw, syncMapFeaturesToContext]
  );

  const [anchorRef, setAnchorRef] = useState<HTMLButtonElement | null>(null);
  const [polygonAnchorRef, setPolygonAnchorRef] =
    useState<HTMLButtonElement | null>(null);
  const [pointAnchorRef, setPointAnchorRef] =
    useState<HTMLButtonElement | null>(null);
  const popperRef = useRef<HTMLDivElement>(null);

  const { syncHasSelected } = useDrawCursorHint({
    map,
    activeTool,
    isDrawingMode,
    isDirectSelectMode,
    hasSelectedFeatures,
  });

  const handleClickOutside = useCallback(
    (event: MouseEvent) => {
      if (!popperRef.current || !anchorRef) {
        return;
      }
      if (!popperRef.current.contains(event.target as Node)) {
        setShowTooltip(false);
        setShowPolygonTooltip(false);
        setShowPointTooltip(false);
      }
    },
    [anchorRef]
  );

  const deleteSelectedOrAllFeatures = useCallback(() => {
    if (!hasFeatures) return;

    // Get all selected features and delete them
    const selectedFeatures = mapDraw.getSelectedIds();
    if (selectedFeatures.length > 0) {
      mapDraw.delete(selectedFeatures);
    } else {
      // If no features are selected, delete all features
      const allFeatures = mapDraw.getAll().features;
      if (allFeatures.length > 0) {
        mapDraw.deleteAll();
      }
    }

    startTransition(() => {
      syncMapFeaturesToContext(mapDraw);
    });
  }, [mapDraw, hasFeatures, syncMapFeaturesToContext]);

  // MapboxDraw only wires Delete/Backspace when controls.trash is true.
  // We hide the stock trash control and use our own button, so re-bind the
  // keys to the same delete behaviour. Like MapboxDraw's own keybindings, only
  // react when focus is inside the map, so Backspace elsewhere on the page
  // (e.g. after clicking the Download button) does not wipe the selection.
  useEffect(() => {
    if (!map) return;

    const isWithinMap = (target: EventTarget | null) =>
      target instanceof Node && map.getContainer().contains(target);

    const isEditableTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target.isContentEditable
      );
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      if (!hasFeatures) return;
      if (!isWithinMap(event.target)) return;
      if (isEditableTarget(event.target)) return;

      event.preventDefault();
      deleteSelectedOrAllFeatures();
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [map, hasFeatures, deleteSelectedOrAllFeatures]);

  useEffect(() => {
    if (isDrawingMode) {
      document.addEventListener("mousedown", handleClickOutside);
    } else {
      document.removeEventListener("mousedown", handleClickOutside);
    }

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [handleClickOutside, isDrawingMode]);

  // Sync button state with actual draw mode and publish interaction flag for
  // data-layer popup suppression (PMTiles hover, GeoServer click, MapPopup).
  useEffect(() => {
    const publishInteraction = (
      drawing: boolean,
      directSelect: boolean,
      selected: boolean
    ) => {
      setMapDrawInteractionActive(map, drawing || directSelect || selected);
    };

    const modePollingInterval = setInterval(() => {
      try {
        const currentMode = mapDraw.getMode();
        const drawing = DRAWING_MODES.includes(currentMode);
        const directSelect = currentMode === "direct_select";
        const selected = mapDraw.getSelectedIds().length > 0;

        // Update ref for mousemove handler (no re-render needed)
        syncHasSelected(selected);
        publishInteraction(drawing, directSelect, selected);

        // Only setState when values actually changed to avoid unnecessary re-renders
        setIsDrawingMode((prev) => (prev !== drawing ? drawing : prev));
        setIsDirectSelectMode((prev) =>
          prev !== directSelect ? directSelect : prev
        );
        setHasSelectedFeatures((prev) => (prev !== selected ? selected : prev));

        // Check if there are any features to enable/disable trash button
        const validFeatureCount = mapDraw
          .getAll()
          .features.filter(isValidSelectionFeature).length;
        const hasFeat = validFeatureCount > 0;
        setHasFeatures((prev) => (prev !== hasFeat ? hasFeat : prev));
      } catch {
        // getMode throws before MapboxDraw is fully mounted via onAdd
        publishInteraction(false, false, false);
      }
    }, 100);
    return () => {
      clearInterval(modePollingInterval);
      setMapDrawInteractionActive(map, false);
    };
  }, [map, mapDraw, syncHasSelected]);

  useEffect(() => {
    if (map) {
      const onUpdateOrDelete = () => {
        const validFeatures = mapDraw
          .getAll()
          .features.filter(isValidSelectionFeature);
        setHasFeatures(validFeatures.length > 0);
        syncMapFeaturesToContext(mapDraw);
      };

      // Tag newly created features with the active selection type before syncing
      const onCreate = (e: { features: Feature[] }) => {
        e.features?.forEach((feature) => {
          if (isValidSelectionFeature(feature)) {
            mapDraw.setFeatureProperty(
              String(feature.id),
              "selectionType",
              activeToolRef.current
            );
          }
        });
        onUpdateOrDelete();
      };

      const publishDrawInteractionFromControl = () => {
        try {
          const mode = mapDraw.getMode();
          const isDrawing = DRAWING_MODES.includes(mode);
          const selected = mapDraw.getSelectedIds().length > 0;
          setMapDrawInteractionActive(
            map,
            isDrawing || mode === "direct_select" || selected
          );
        } catch {
          setMapDrawInteractionActive(map, false);
        }
      };

      const onModeChanged = (e: { mode: string }) => {
        // Rectangle mode owns its interaction snapshot and restoration.
        // The point tool keeps panning on: a drag pans, a click places a point.
        if (e.mode !== DRAW_RECTANGLE_MODE) {
          if (e.mode === DRAW_POLYGON_MODE) {
            map.dragPan.disable(); // Optional: prevent accidental pan
          } else if (!rectangleInteractionRef.current) {
            map.dragPan.enable();
          }
        }
        rectangleInteractionRef.current = e.mode === DRAW_RECTANGLE_MODE;
        // Immediate flag update (do not wait for the 100ms poll) so PMTiles
        // hover / other popups suppress as soon as draw mode starts.
        publishDrawInteractionFromControl();
      };

      const onSelectionChanged = () => {
        publishDrawInteractionFromControl();
      };

      // Placed points use the pin image. Add it when the map needs it.
      const onImageMissing = (e: { id: string }) =>
        addMissingPointPinImage(map, e.id);

      map.on("styleimagemissing", onImageMissing);
      map.addControl(mapDraw as unknown as IControl);
      map.on("draw.create", onCreate);
      map.on("draw.delete", onUpdateOrDelete);
      map.on("draw.update", onUpdateOrDelete);
      map.on("draw.modechange", onModeChanged);
      map.on("draw.selectionchange", onSelectionChanged);

      return () => {
        try {
          map.off("draw.create", onCreate);
          map.off("draw.delete", onUpdateOrDelete);
          map.off("draw.update", onUpdateOrDelete);
          map.off("draw.modechange", onModeChanged);
          map.off("draw.selectionchange", onSelectionChanged);
          map.off("styleimagemissing", onImageMissing);
          map.removeControl(mapDraw as unknown as IControl);
          setMapDrawInteractionActive(map, false);
        } catch (ignored) {
          /* can be ignored */
        }
      };
    }
  }, [mapDraw, map, syncMapFeaturesToContext]);

  // Hash of the geometry currently on the map. We use this — instead of the
  // `features` array reference — as the effect dependency, so the map only
  // re-syncs when polygons actually change shape (not when the parent
  // re-renders with identical content).
  const drawnGeometryHash = useMemo(
    () =>
      features
        .filter(isValidSelectionFeature)
        .map(
          (f) =>
            `${f.geometry.type}|${JSON.stringify(
              f.geometry.coordinates
            )}|${f.properties?.selectionType ?? ""}`
        )
        .join("§"),
    [features]
  );

  // Effect for init map draw features (bbox rectangles and polygons)
  useEffect(() => {
    if (!map || !mapDraw) return;

    mapDraw.deleteAll();
    features.filter(isValidSelectionFeature).forEach((f) => mapDraw.add(f));

    // Recreate conditions with new onRemove callback referencing new feature id
    startTransition(() => syncMapFeaturesToContext(mapDraw));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawnGeometryHash, map, mapDraw]);

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 0 }}>
      {map &&
        selections
          .filter(
            (feature) =>
              feature.geometry.type !== "Point" &&
              (feature.properties?.selectionType ?? "bbox") === "bbox"
          )
          .map((feature, index) => (
            <SelectionMarker
              draw={mapDraw}
              key={feature.id}
              map={map}
              feature={feature}
              number={index + 1}
              onRemove={removeSelection}
            />
          ))}
      {map &&
        selections
          .filter((feature) => feature.geometry.type === "Point")
          .map((feature, index) => (
            <SelectionMarker
              draw={mapDraw}
              key={feature.id}
              map={map}
              feature={feature}
              number={index + 1}
              onRemove={removeSelection}
              label="Point"
            />
          ))}
      <MenuHintTooltip
        hint="Subset Bounding Box Selection"
        disable={isDrawingMode && activeTool === "bbox"}
      >
        <IconButton
          aria-label="draw-rect-menu"
          id={MENU_ID}
          data-testid={MENU_ID}
          ref={setAnchorRef}
          onClick={handleIconClick}
          sx={switcherIconButtonSx(isDrawingMode && activeTool === "bbox")}
        >
          <BboxSelectionIcon
            color={isDrawingMode && activeTool === "bbox" ? "white" : undefined}
          />
        </IconButton>
      </MenuHintTooltip>

      <MenuTooltip
        open={showTooltip}
        anchorEl={anchorRef}
        title="Bounding Box Selection"
        description="Use bounding box tool to draw a rectangle as selection."
        icon={<BboxTooltipIcon />}
        onClose={handleCloseTooltip}
        hideIconOnSmallScreen
      />

      <MenuHintTooltip
        hint="Subset Polygon Selection"
        disable={isDrawingMode && activeTool === "polygon"}
      >
        <IconButton
          aria-label="polygon-selection-menu"
          id={POLYGON_MENU_ID}
          data-testid={POLYGON_MENU_ID}
          ref={setPolygonAnchorRef}
          onClick={handlePolygonClick}
          sx={switcherIconButtonSx(isDrawingMode && activeTool === "polygon")}
        >
          <PolygonSelectionIcon
            color={
              isDrawingMode && activeTool === "polygon" ? "white" : undefined
            }
          />
        </IconButton>
      </MenuHintTooltip>

      <MenuTooltip
        open={showPolygonTooltip}
        anchorEl={polygonAnchorRef}
        title="Polygon Selection"
        description="Use polygon tool to draw several points to complete a selection."
        icon={<PolygonSelectionTooltipIcon />}
        onClose={handleClosePolygonTooltip}
        hideIconOnSmallScreen
      />

      {showPointTool && (
        <>
          <MenuHintTooltip
            hint="Subset Point Selection"
            disable={isDrawingMode && activeTool === "point"}
          >
            <IconButton
              aria-label="point-selection-menu"
              id={POINT_MENU_ID}
              data-testid={POINT_MENU_ID}
              ref={setPointAnchorRef}
              onClick={handlePointClick}
              sx={switcherIconButtonSx(isDrawingMode && activeTool === "point")}
            >
              <PointSelectionIcon />
            </IconButton>
          </MenuHintTooltip>

          <MenuTooltip
            open={showPointTooltip}
            anchorEl={pointAnchorRef}
            title="Point Selection"
            description="Use point tool to place a point as selection."
            icon={<PointSelectionIcon />}
            onClose={handleClosePointTooltip}
            hideIconOnSmallScreen
          />
        </>
      )}
    </Box>
  );
};

export { DRAW_RECTANGLE_MODE, DRAW_POLYGON_MODE, DRAW_POINT_MODE };
export default SpatialSelectionTool;
