import React, {
  FC,
  SyntheticEvent,
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Box,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  FormGroup,
  alpha,
} from "@mui/material";
import { gap, padding } from "@/styles/constants";
import {
  ParameterState,
  SelectedStaticArea,
  updateFilterPolygon,
  updateFilterStaticAreas,
} from "@/app/store/componentParamReducer";
import { useAppDispatch, useAppSelector } from "@/app/store/hooks";
import { featureCollection } from "@turf/helpers";
import { union } from "@turf/union";
import { isValidPolygonFeature } from "@/utils/GeoJsonUtils";
import {
  fetchAllenCoralAtlasOptions,
  fetchMarineEcoregionOptions,
  fetchMarineParkOptions,
  BoundaryName,
  BoundaryProperties,
  STATIC_LAYER_LABEL_LAYOUT,
  STATIC_LAYER_LABEL_PAINT,
} from "../map/mapbox/layers/StaticLayer";
import { TestHelper } from "../common/test/helper";
import { cqlDefaultFilters, StaticAreasFilter } from "../common/cqlFilters";
import useBreakpoint from "../../hooks/useBreakpoint";
import ReactMap from "../map/mapbox/Map";
import MapContext from "../map/mapbox/MapContext";
import Controls from "../map/mapbox/controls/Controls";
import NavigationControl from "../map/mapbox/controls/NavigationControl";
import ScaleControl from "../map/mapbox/controls/ScaleControl";
import DisplayCoordinate from "../map/mapbox/controls/DisplayCoordinate";
import MenuControlGroup from "../map/mapbox/controls/menu/MenuControlGroup";
import BaseMapSwitcher from "../map/mapbox/controls/menu/BaseMapSwitcher";
import MenuControl from "../map/mapbox/controls/menu/MenuControl";
import SpatialSelectionTool, {
  SelectionFeature,
} from "@/components/map/mapbox/controls/menu/SpatialSelectionTool";
import ResetSelections from "../map/mapbox/controls/menu/ResetSelections";
import {
  cssFontFamilyToMapboxTextFont,
  fitToBound,
  overallBoundingBox,
} from "../../utils/MapUtils";
import { portalTheme as theme } from "../../styles";
import StyledTabs from "../common/tab/StyledTabs";
import StyledTab from "../common/tab/StyledTab";
import { Feature, FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { stringToColor } from "../common/colors/colorsUtils";
import { addMenuOverlayLayer } from "../map/mapbox/layerOrder";

const MAP_ID = "location-filter-map";

type LocationFilterMode = "marineEcoregion" | "allenCoralAtlas" | "marinePark";

interface LocationOptionType {
  boundaryName: string;
  value: string;
  label: string;
  geo?: FeatureCollection<Polygon | MultiPolygon, BoundaryProperties>;
}

interface LocationFilterProps {}

const SelectedAreaLayer: FC<{
  areas: FeatureCollection<Polygon | MultiPolygon> | undefined;
}> = ({ areas }) => {
  const { map } = React.useContext(MapContext);

  useEffect(() => {
    if (!map) return;

    const sourceId = "selected-area-source";
    const layerId = "selected-area-layer";
    const labelLayerId = "selected-area-label-layer";

    const addLayer = () => {
      const data = areas?.features?.length
        ? areas
        : { type: "FeatureCollection" as const, features: [] };

      if (!map.getSource(sourceId)) {
        map.addSource(sourceId, {
          type: "geojson",
          data,
        });

        addMenuOverlayLayer(map, {
          id: layerId,
          type: "fill",
          source: sourceId,
          paint: {
            "fill-color": stringToColor(layerId),
            "fill-outline-color": "black",
          },
        });

        addMenuOverlayLayer(map, {
          id: labelLayerId,
          type: "symbol",
          source: sourceId,
          layout: {
            ...STATIC_LAYER_LABEL_LAYOUT,
            "text-field": ["get", "name"],
            "text-font": cssFontFamilyToMapboxTextFont(
              theme.typography.body2Regular.fontFamily,
              { fontWeight: theme.typography.body2Regular.fontWeight }
            ),
          },
          paint: STATIC_LAYER_LABEL_PAINT,
        });
      } else {
        (
          map.getSource(sourceId) as { setData: (d: typeof data) => void }
        ).setData(data);
      }
    };
    const onStyleData = () => {
      if (!map.getSource(sourceId)) {
        addLayer();
      }
    };

    if (map.isStyleLoaded()) {
      addLayer();
    } else {
      map.once("styledata", addLayer);
    }

    map.on("styledata", onStyleData);

    return () => {
      map.off("styledata", onStyleData);
      map.off("styledata", addLayer);
    };
  }, [map, areas]);

  return null;
};

const LocationCheckboxList: FC<{
  options: LocationOptionType[];
  selectedValues: Set<string>;
  onToggle: (value: string, checked: boolean) => void;
  testId: string;
  isMobile?: boolean;
}> = ({ options, selectedValues, onToggle, testId, isMobile }) => (
  <Box
    data-testid={testId}
    sx={{
      width: "100%",
      maxHeight: isMobile ? "calc(100vh - 360px)" : "420px",
      minHeight: 0,
      overflowY: "auto",
      overflowX: "hidden",
      // Chrome ignores ::-webkit-scrollbar styles (including the global 8px
      // width from ScrollBar.tsx) once scrollbar-color is set, so
      // scrollbar-color is limited to browsers without ::-webkit-scrollbar
      // (Firefox).
      "@supports not selector(::-webkit-scrollbar)": {
        scrollbarColor: `${alpha(theme.palette.primary1, 0.7)} ${alpha(theme.palette.primary1, 0.1)}`,
      },
      "&::-webkit-scrollbar-thumb": {
        backgroundColor: alpha(theme.palette.primary1, 0.7),
      },
      "&::-webkit-scrollbar-track": {
        backgroundColor: alpha(theme.palette.primary1, 0.1),
      },
    }}
  >
    <FormGroup
      sx={{
        display: "flex",
        flexDirection: "column",
        flexWrap: "nowrap",
        alignItems: "stretch",
        width: "100%",
      }}
    >
      {options.map((item) => (
        <FormControlLabel
          key={item.value}
          control={
            <Checkbox
              checked={selectedValues.has(item.value)}
              onChange={(_, checked) => onToggle(item.value, checked)}
              data-testid={`checkbox-item-${item.value}`}
              sx={{
                "&.Mui-checked": {
                  color: theme.palette.primary1,
                },
                "&:not(.Mui-checked)": {
                  color: theme.palette.primary1,
                },
              }}
            />
          }
          label={item.label || "Unknown"}
          sx={{
            marginLeft: 0,
            marginRight: 0,
            alignItems: "flex-start",
            width: "100%",
            ".MuiFormControlLabel-label": {
              ...theme.typography.title2Regular,
              color: theme.palette.text2,
              whiteSpace: "normal",
              wordBreak: "break-word",
            },
          }}
        />
      ))}
    </FormGroup>
  </Box>
);

const modeRadios: { value: LocationFilterMode; label: string }[] = [
  { value: "marinePark", label: "Australian Marine Parks" },
  { value: "allenCoralAtlas", label: "Allen Coral Atlas" },
  { value: "marineEcoregion", label: "Marine Ecoregions of the World" },
];

const LocationFilter: FC<LocationFilterProps> = () => {
  const dispatch = useAppDispatch();
  // Must use useAppSelector instead of useMemo to subscribe to state changes
  const componentParam: ParameterState = useAppSelector((s) => s.paramReducer);
  const [filterMode, setFilterMode] =
    useState<LocationFilterMode>("marinePark");
  const [mapReady, setMapReady] = useState(false);
  const handleMapReady = useCallback(() => setMapReady(true), []);

  const [marineParkOptions, setMarineParkOptions] = useState<
    LocationOptionType[]
  >([]);
  const [marineEcoregionOptions, setMarineEcoregionOptions] = useState<
    LocationOptionType[]
  >([]);
  const [allenCoralAtlasOptions, setAllenCoralAtlasOptions] = useState<
    LocationOptionType[]
  >([]);

  const [selectedMarineParkValues, setSelectedMarineParkValues] = useState<
    Set<string>
  >(() => {
    const parkSet = new Set<string>();
    componentParam.staticAreas?.forEach((area) => {
      if (area.boundaryName === BoundaryName.AUSTRALIAN_MARINE_PARKS) {
        parkSet.add("" + area.value);
      }
    });
    return parkSet;
  });

  const [selectedMarineEcoregionValues, setSelectedMarineEcoregionValues] =
    useState<Set<string>>(() => {
      const ecoregionSet = new Set<string>();
      componentParam.staticAreas?.forEach((area) => {
        if (area.boundaryName === BoundaryName.MEOW) {
          ecoregionSet.add("" + area.value);
        }
      });
      return ecoregionSet;
    });

  const [selectedAllenCoralAtlasValues, setSelectedAllenCoralAtlasValues] =
    useState<Set<string>>(() => {
      const coralAtlasSet = new Set<string>();
      componentParam.staticAreas?.forEach((area) => {
        if (area.boundaryName === BoundaryName.CORAL_ATLAS) {
          coralAtlasSet.add("" + area.value);
        }
      });
      return coralAtlasSet;
    });
  const [drawFeatures, setDrawFeatures] = useState<
    Feature<Polygon | MultiPolygon>[]
  >(() => componentParam.polygon?.properties?.drawFeatures || []);
  const removeFeatureRef = useRef<((id: string) => void) | null>(null);

  const { isMobile } = useBreakpoint();

  if (isMobile && mapReady) {
    setMapReady(false);
  }
  useEffect(() => {
    let cancelled = false;
    fetchMarineParkOptions(false)
      .then((opts) => {
        if (!cancelled) setMarineParkOptions(opts);
      })
      .catch((error) => {
        console.error("Error fetching Marine Park JSON:", error);
      });
    fetchMarineEcoregionOptions(false)
      .then((opts) => {
        if (!cancelled) setMarineEcoregionOptions(opts);
      })
      .catch((error) => {
        console.error("Error fetching Marine Ecoregion JSON:", error);
      });
    fetchAllenCoralAtlasOptions(false)
      .then((opts) => {
        if (!cancelled) setAllenCoralAtlasOptions(opts);
      })
      .catch((error) => {
        console.error("Error fetching Allen Coral Atlas JSON:", error);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const getStaticAreasFromSets = useCallback(
    (
      parks: Set<string>,
      ecoregions: Set<string>,
      coralAtlas: Set<string>
    ): SelectedStaticArea[] => {
      const result: SelectedStaticArea[] = [];
      parks.forEach((v) =>
        result.push({
          boundaryName: BoundaryName.AUSTRALIAN_MARINE_PARKS,
          value: v,
        })
      );
      ecoregions.forEach((v) =>
        result.push({
          boundaryName: BoundaryName.MEOW,
          value: v,
        })
      );
      coralAtlas.forEach((v) =>
        result.push({
          boundaryName: BoundaryName.CORAL_ATLAS,
          value: v,
        })
      );
      return result;
    },
    []
  );

  const handleFilterModeChange = useCallback(
    (_: SyntheticEvent, newValue: number) => {
      const mode = modeRadios[newValue].value;
      setFilterMode(mode);
    },
    []
  );

  const handleMarineParkCheckboxChange = useCallback(
    (parkValue: string, checked: boolean) => {
      const next = new Set(selectedMarineParkValues);
      if (checked) next.add(parkValue);
      else next.delete(parkValue);

      setSelectedMarineParkValues(next);

      dispatch(
        updateFilterStaticAreas(
          getStaticAreasFromSets(
            next,
            selectedMarineEcoregionValues,
            selectedAllenCoralAtlasValues
          )
        )
      );
    },
    [
      dispatch,
      selectedMarineEcoregionValues,
      selectedAllenCoralAtlasValues,
      selectedMarineParkValues,
      getStaticAreasFromSets,
    ]
  );

  const handleMarineEcoregionCheckboxChange = useCallback(
    (ecoregionValue: string, checked: boolean) => {
      const next = new Set(selectedMarineEcoregionValues);
      if (checked) next.add(ecoregionValue);
      else next.delete(ecoregionValue);

      setSelectedMarineEcoregionValues(next);

      dispatch(
        updateFilterStaticAreas(
          getStaticAreasFromSets(
            selectedMarineParkValues,
            next,
            selectedAllenCoralAtlasValues
          )
        )
      );
    },
    [
      dispatch,
      selectedMarineParkValues,
      selectedAllenCoralAtlasValues,
      selectedMarineEcoregionValues,
      getStaticAreasFromSets,
    ]
  );

  const handleAllenCoralAtlasCheckboxChange = useCallback(
    (coralValue: string, checked: boolean) => {
      const next = new Set(selectedAllenCoralAtlasValues);
      if (checked) next.add(coralValue);
      else next.delete(coralValue);

      setSelectedAllenCoralAtlasValues(next);

      dispatch(
        updateFilterStaticAreas(
          getStaticAreasFromSets(
            selectedMarineParkValues,
            selectedMarineEcoregionValues,
            next
          )
        )
      );
    },
    [
      dispatch,
      selectedMarineParkValues,
      selectedMarineEcoregionValues,
      selectedAllenCoralAtlasValues,
      getStaticAreasFromSets,
    ]
  );

  const handleFeaturesChange = useCallback(
    (newFeatures: SelectionFeature[], removeFeature: (id: string) => void) => {
      removeFeatureRef.current = removeFeature;
      const validFeatures = newFeatures.filter(
        isValidPolygonFeature
      ) as Feature<Polygon | MultiPolygon>[];
      setDrawFeatures(validFeatures);

      if (validFeatures.length === 0) {
        dispatch(updateFilterPolygon(undefined));
        return;
      }

      let merged: Feature<Polygon | MultiPolygon> | undefined;
      if (validFeatures.length === 1) {
        merged = { ...validFeatures[0] };
      } else {
        try {
          merged = union(featureCollection(validFeatures)) ?? undefined;
        } catch (e) {
          console.error(
            "Turf union failed in handleFeaturesChange:",
            e,
            validFeatures
          );
          merged = undefined;
        }
      }

      if (merged && isValidPolygonFeature(merged)) {
        merged.properties = {
          ...merged.properties,
          drawFeatures: validFeatures,
        };
        dispatch(updateFilterPolygon(merged));
      } else {
        dispatch(updateFilterPolygon(undefined));
      }
    },
    [dispatch]
  );

  const handleClearDrawFeatures = useCallback(() => {
    setDrawFeatures([]);
    dispatch(updateFilterPolygon(undefined));
  }, [dispatch]);

  const staticAreaHighlightCollection = useMemo(():
    | FeatureCollection<Polygon | MultiPolygon>
    | undefined => {
    const allFeats: Feature<Polygon | MultiPolygon>[] = [];

    if (selectedMarineParkValues.size > 0) {
      marineParkOptions
        .filter((o) => o.geo && selectedMarineParkValues.has(o.value))
        .forEach((o) => {
          const feature = o.geo!.features[0];
          if (feature) {
            allFeats.push({
              ...feature,
              properties: {
                ...feature.properties,
                name: feature.properties?.RESNAME ?? o.label,
              },
            });
          }
        });
    }

    if (selectedMarineEcoregionValues.size > 0) {
      marineEcoregionOptions
        .filter((o) => o.geo && selectedMarineEcoregionValues.has(o.value))
        .forEach((o) => {
          const feature = o.geo!.features[0];
          if (feature) {
            allFeats.push({
              ...feature,
              properties: {
                ...feature.properties,
                name: feature.properties?.ECOREGION ?? o.label,
              },
            });
          }
        });
    }

    if (selectedAllenCoralAtlasValues.size > 0) {
      allenCoralAtlasOptions
        .filter((o) => o.geo && selectedAllenCoralAtlasValues.has(o.value))
        .forEach((o) => {
          const feature = o.geo!.features[0];
          if (feature) {
            allFeats.push({
              ...feature,
              properties: {
                ...feature.properties,
                name: feature.properties?.ECOREGION ?? o.label,
              },
            });
          }
        });
    }

    if (allFeats.length === 0) return undefined;
    return { type: "FeatureCollection", features: allFeats };
  }, [
    marineParkOptions,
    selectedMarineParkValues,
    marineEcoregionOptions,
    selectedMarineEcoregionValues,
    allenCoralAtlasOptions,
    selectedAllenCoralAtlasValues,
  ]);

  const mergedPolygonForTests = useMemo(() => {
    const parkFeats = marineParkOptions
      .filter((o) => o.geo && selectedMarineParkValues.has(o.value))
      .map((o) => o.geo!.features[0])
      .filter(Boolean);

    const ecoregionFeats = marineEcoregionOptions
      .filter((o) => o.geo && selectedMarineEcoregionValues.has(o.value))
      .map((o) => o.geo!.features[0])
      .filter(Boolean);

    const coralFeats = allenCoralAtlasOptions
      .filter((o) => o.geo && selectedAllenCoralAtlasValues.has(o.value))
      .map((o) => o.geo!.features[0])
      .filter(Boolean);

    const allFeats = [
      ...parkFeats,
      ...ecoregionFeats,
      ...coralFeats,
      ...drawFeatures,
    ];

    if (allFeats.length === 0) return undefined;
    if (allFeats.length === 1) return allFeats[0];
    try {
      return union(featureCollection(allFeats)) ?? undefined;
    } catch (e) {
      console.error("Turf union failed in mergedPolygonForTests:", e, allFeats);
      return undefined;
    }
  }, [
    marineParkOptions,
    selectedMarineParkValues,
    marineEcoregionOptions,
    selectedMarineEcoregionValues,
    allenCoralAtlasOptions,
    selectedAllenCoralAtlasValues,
    drawFeatures,
  ]);

  useEffect(() => {
    startTransition(() => {
      // Sync static areas
      const staticAreas = componentParam.staticAreas || [];
      const parks = new Set<string>();
      const ecoregions = new Set<string>();
      const coralAtlas = new Set<string>();

      staticAreas.forEach((area) => {
        if (area.boundaryName === BoundaryName.AUSTRALIAN_MARINE_PARKS) {
          parks.add("" + area.value);
        } else if (area.boundaryName === BoundaryName.MEOW) {
          ecoregions.add("" + area.value);
        } else if (area.boundaryName === BoundaryName.CORAL_ATLAS) {
          coralAtlas.add("" + area.value);
        }
      });

      setSelectedMarineParkValues(parks);
      setSelectedMarineEcoregionValues(ecoregions);
      setSelectedAllenCoralAtlasValues(coralAtlas);

      // Sync drawn features
      const drawn = componentParam.polygon?.properties?.drawFeatures || [];
      setDrawFeatures(drawn);
    });
  }, [componentParam.staticAreas, componentParam.polygon]);

  if (marineParkOptions.length === 0) {
    return (
      <Box
        role="status"
        aria-label="Loading location filter…"
        sx={{
          minHeight: 160,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "column",
          gap: 2,
        }}
      >
        <CircularProgress aria-hidden="true" />
      </Box>
    );
  }

  return (
    <Box sx={{ position: "relative", width: "100%" }}>
      <StyledTabs
        value={modeRadios.findIndex((m) => m.value === filterMode)}
        onChange={handleFilterModeChange}
        sx={{
          backgroundColor: alpha(theme.palette.primary6, 0.8),
          boxShadow: theme.designTokens.elevation.tabBarInset,
          borderTopLeftRadius: theme.designTokens.borderRadius.md,
          borderTopRightRadius: theme.designTokens.borderRadius.md,
          borderBottom: "none",
          px: isMobile ? "12px" : "28px",
          "& .MuiTab-root": { my: 2 },
        }}
      >
        {modeRadios.map((m) => {
          let hasSelection = false;
          if (m.value === "marinePark")
            hasSelection = selectedMarineParkValues.size > 0;
          if (m.value === "marineEcoregion")
            hasSelection = selectedMarineEcoregionValues.size > 0;
          if (m.value === "allenCoralAtlas")
            hasSelection = selectedAllenCoralAtlasValues.size > 0;

          return (
            <StyledTab
              key={m.value}
              label={m.label}
              showBadge={hasSelection}
              sx={{ textTransform: "none" }}
            />
          );
        })}
      </StyledTabs>

      <Box
        sx={{
          display: "flex",
          flexDirection: isMobile ? "column" : "row",
          width: "100%",
          padding: padding.large,
          py: isMobile ? padding.large : 1.25,
          pl: isMobile ? padding.large : 4,
          pr: isMobile ? padding.large : 1.5,
          gap: 2,
        }}
      >
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            flex: isMobile ? 1 : { xs: "0 0 280px", lg: "0 0 376px" },
            gap: gap.md,
            minWidth: 0,
            minHeight: 0,
          }}
        >
          {filterMode === "marinePark" && (
            <LocationCheckboxList
              options={marineParkOptions}
              selectedValues={selectedMarineParkValues}
              onToggle={handleMarineParkCheckboxChange}
              testId="marine-park-checkbox-scroll"
              isMobile={isMobile}
            />
          )}
          {filterMode === "marineEcoregion" && (
            <LocationCheckboxList
              options={marineEcoregionOptions}
              selectedValues={selectedMarineEcoregionValues}
              onToggle={handleMarineEcoregionCheckboxChange}
              testId="marine-ecoregion-checkbox-scroll"
              isMobile={isMobile}
            />
          )}
          {filterMode === "allenCoralAtlas" && (
            <LocationCheckboxList
              options={allenCoralAtlasOptions}
              selectedValues={selectedAllenCoralAtlasValues}
              onToggle={handleAllenCoralAtlasCheckboxChange}
              testId="allen-coral-atlas-checkbox-scroll"
              isMobile={isMobile}
            />
          )}
        </Box>

        {!isMobile && (
          <Box
            id={MAP_ID}
            sx={{ flex: 1, minHeight: "420px", position: "relative" }}
          >
            {!mapReady && (
              <Box
                role="status"
                aria-label="Loading map…"
                sx={{
                  position: "absolute",
                  inset: 0,
                  zIndex: 1,
                  bgcolor: alpha(theme.palette.background.paper, 0.85),
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexDirection: "column",
                  gap: 2,
                }}
              >
                <CircularProgress aria-hidden="true" />
              </Box>
            )}
            {/* Mercator draws polygon edges as straight lines */}
            <ReactMap
              panelId={MAP_ID}
              zoom={0}
              projection="mercator"
              onLoad={handleMapReady}
            >
              <Controls>
                <SelectedAreaLayer areas={staticAreaHighlightCollection} />
                <NavigationControl
                  // Reset flies back to the world view centred on Australia
                  onReset={(map) =>
                    fitToBound(map, overallBoundingBox(undefined), {
                      animate: true,
                      baseZoom: 0,
                    })
                  }
                />
                <ScaleControl />
                <DisplayCoordinate />
                <MenuControlGroup>
                  <MenuControl menu={<BaseMapSwitcher />} />
                  <MenuControl
                    menu={
                      <SpatialSelectionTool
                        features={drawFeatures}
                        onChangeFeatures={handleFeaturesChange}
                      />
                    }
                  />
                  <MenuControl
                    standalone
                    menu={
                      <ResetSelections
                        disabled={drawFeatures.length === 0}
                        onReset={handleClearDrawFeatures}
                        hint="Reset Area Selection"
                      />
                    }
                  />
                </MenuControlGroup>
              </Controls>
            </ReactMap>
          </Box>
        )}
      </Box>

      <TestHelper
        id="selected-location"
        getSelectedLocationIntersects={() => {
          const funcStaticAreas = cqlDefaultFilters.get(
            "STATIC_AREAS"
          ) as StaticAreasFilter;
          const staticAreas = getStaticAreasFromSets(
            selectedMarineParkValues,
            selectedMarineEcoregionValues,
            selectedAllenCoralAtlasValues
          );
          return mergedPolygonForTests
            ? funcStaticAreas(staticAreas)
            : undefined;
        }}
      />
    </Box>
  );
};

export default LocationFilter;
