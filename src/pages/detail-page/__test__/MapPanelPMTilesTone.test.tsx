import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { ThemeProvider } from "@mui/material/styles";
import AppTheme from "@/styles/theme";
import { DENSITY_COLOR_BANDS } from "@/components/map/mapbox/layers/pmtiles/Common";
import MapPanel from "../features/MapPanel";

const BASE_MAP_KEY = "detail_page_base_map_id";

const mocks = vi.hoisted(() => ({
  nullComponent: async (importOriginal: () => Promise<object>) => ({
    ...(await importOriginal()),
    default: () => null,
  }),
  collection: {
    id: "collection-1",
    getDatasetType: () => ["parquet"],
    getWMSLinks: () => [],
    hasCloudOptimisedData: () => true,
    getBBox: () => [],
    getScope: () => "dataset",
    getExtent: () => undefined,
  },
}));

vi.mock("../context/detail-page-context", () => ({
  useDetailPageContext: () => ({
    collection: mocks.collection,
    downloadConditions: [],
    getAndSetDownloadConditions: vi.fn(),
    clearDownloadConditions: vi.fn(),
    lastSelectedMapLayer: null,
    setLastSelectedMapLayer: vi.fn(),
    selectedWmsLayer: undefined,
    setSelectedWmsLayer: vi.fn(),
    downloadService: undefined,
    selectedCoKey: undefined,
    setSelectedCoKey: vi.fn(),
    selectionGeneration: 0,
    isCurrentSelectionGeneration: () => true,
    setMapSubsettingCapabilities: vi.fn(),
    isSubsettingSupported: () => false,
  }),
}));

// Real wiring under test: MapPanel -> BaseMapSwitcher.onChange -> tone ->
// PMTilesHexLayer.baseMapTone and PMTilesLegend. Everything else is stubbed.
vi.mock("@/components/map/mapbox/Map", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock(
  "@/components/map/mapbox/controls/Controls",
  async (importOriginal) => ({
    ...((await importOriginal()) as object),
    default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  })
);
vi.mock("@/components/map/mapbox/layers/Layers", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock(
  "@/components/map/mapbox/controls/menu/MenuControlGroup",
  async (importOriginal) => ({
    ...((await importOriginal()) as object),
    default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  })
);
vi.mock(
  "@/components/map/mapbox/controls/menu/MenuControl",
  async (importOriginal) => ({
    ...((await importOriginal()) as object),
    default: ({ menu }: { menu: React.ReactNode }) => <>{menu}</>,
  })
);
// Stands in for the real switcher: the buttons fire onChange like a pick would.
vi.mock("@/components/map/mapbox/controls/menu/BaseMapSwitcher", () => ({
  default: ({ onChange }: { onChange?: (id: string) => void }) => (
    <>
      <button onClick={() => onChange?.("1")}>street</button>
      <button onClick={() => onChange?.("2")}>topographic</button>
      <button onClick={() => onChange?.("3")}>satellite</button>
      <button onClick={() => onChange?.("4")}>imagery</button>
    </>
  ),
}));
vi.mock("@/components/map/mapbox/layers/pmtiles/PMTilesLayer", () => {
  const FakePMTilesLayer = ({
    baseMapTone,
    onSupportChange,
  }: {
    baseMapTone?: string;
    onSupportChange?: (supported: boolean) => void;
  }) => {
    useEffect(() => onSupportChange?.(true), [onSupportChange]);
    return <div data-testid="pmtiles-layer" data-tone={baseMapTone} />;
  };
  return { default: FakePMTilesLayer };
});

vi.mock(
  "@/components/map/mapbox/controls/NavigationControl",
  mocks.nullComponent
);
vi.mock("@/components/map/mapbox/controls/ScaleControl", mocks.nullComponent);
vi.mock(
  "@/components/map/mapbox/controls/DisplayCoordinate",
  mocks.nullComponent
);
vi.mock("@/components/map/mapbox/controls/menu/DateRange", mocks.nullComponent);
vi.mock("@/components/map/mapbox/controls/menu/DrawRect", mocks.nullComponent);
vi.mock(
  "@/components/map/mapbox/controls/menu/ResetSelections",
  mocks.nullComponent
);
vi.mock(
  "@/components/map/mapbox/layers/FitToSpatialExtentsLayer",
  mocks.nullComponent
);
vi.mock("@/components/map/mapbox/layers/GeojsonLayer", mocks.nullComponent);
vi.mock(
  "@/components/map/mapbox/layers/raster-layers/GeoServerLayer",
  mocks.nullComponent
);
vi.mock(
  "@/components/map/mapbox/layers/raster-layers/gridded-raster-layer/GriddedRasterLayer",
  mocks.nullComponent
);
vi.mock(
  "@/components/map/mapbox/layers/StaticLayer",
  async (importOriginal) => ({
    ...((await importOriginal()) as object),
    createStaticLayers: () => null,
  })
);
vi.mock(
  "@/components/map/mapbox/controls/menu/ReferenceLayerSwitcher",
  async (importOriginal) => ({
    ...((await importOriginal()) as object),
    default: () => null,
  })
);
vi.mock(
  "@/components/map/mapbox/controls/menu/MapLayerSwitcher",
  async (importOriginal) => ({
    ...((await importOriginal()) as object),
    default: () => null,
  })
);
vi.mock(
  "@/components/map/mapbox/layers/raster-layers/gridded-raster-layer/useGriddedRasterLayer",
  () => ({
    default: () => ({
      hasProducts: false,
      loading: false,
      hasDates: false,
      layerProps: { products: [], layerConfig: undefined },
      dateSliderKey: "k",
      dateSliderProps: {},
    }),
  })
);
vi.mock(
  "@/components/map/mapbox/layers/raster-layers/gridded-raster-layer/useGriddedLegendRange",
  () => ({ default: () => ({}) })
);

const renderPanel = () =>
  render(
    <ThemeProvider theme={AppTheme}>
      <MapPanel />
    </ThemeProvider>
  );

const legendFills = () =>
  Array.from(
    screen.getByTestId("pmtiles-legend").querySelectorAll("polygon")
  ).map((p) => p.getAttribute("fill"));

const toneOf = () => screen.getByTestId("pmtiles-layer").dataset.tone;

describe("MapPanel base map -> PMTiles tone wiring", () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  it("starts light on the default Street Map", async () => {
    renderPanel();

    await waitFor(() => expect(screen.getByTestId("pmtiles-legend")));
    expect(toneOf()).toBe("light");
    expect(legendFills()).toEqual(
      DENSITY_COLOR_BANDS.light.map((b) => b.color)
    );
  });

  it("starts dark when the saved base map is imagery", async () => {
    localStorage.setItem(BASE_MAP_KEY, "3");

    renderPanel();

    await waitFor(() => expect(screen.getByTestId("pmtiles-legend")));
    expect(toneOf()).toBe("dark");
    expect(legendFills()).toEqual(DENSITY_COLOR_BANDS.dark.map((b) => b.color));
  });

  it.each([
    ["satellite", "dark"],
    ["imagery", "dark"],
    ["street", "light"],
    ["topographic", "light"],
  ] as const)(
    "picking %s gives the layer and legend the %s tone",
    async (pick, tone) => {
      // Start from the opposite tone so a pick has to change something
      localStorage.setItem(BASE_MAP_KEY, tone === "dark" ? "1" : "3");
      const user = userEvent.setup();
      renderPanel();
      await waitFor(() => expect(screen.getByTestId("pmtiles-legend")));

      await user.click(screen.getByRole("button", { name: pick }));

      expect(toneOf()).toBe(tone);
      expect(legendFills()).toEqual(
        DENSITY_COLOR_BANDS[tone].map((b) => b.color)
      );
    }
  );
});
