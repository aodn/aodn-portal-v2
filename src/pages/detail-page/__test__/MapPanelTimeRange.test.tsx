import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import AppTheme from "@/styles/theme";
import { toUtcDayjs } from "@/utils/DateUtils";
import MapPanel from "../features/MapPanel";

const PRODUCT_ID = "satellite_sst:sea_surface_temperature";

const mocks = vi.hoisted(() => ({
  nullComponent: async (importOriginal: () => Promise<object>) => ({
    ...(await importOriginal()),
    default: () => null,
  }),
  setMapSubsettingCapabilities: vi.fn(),
  griddedProducts: [] as Array<{ id: string; dates: string[] }>,
}));

// The collection metadata range is wider than the tiler dates
const collection = {
  id: "collection-1",
  getDatasetType: () => ["zarr"],
  getWMSLinks: () => [],
  hasCloudOptimisedData: () => true,
  getBBox: () => [],
  getScope: () => "dataset",
  getExtent: () => ({
    getOverallTemporalRange: () => [
      toUtcDayjs("2002-07-04"),
      toUtcDayjs("2024-12-26"),
    ],
  }),
};

vi.mock("../context/detail-page-context", () => ({
  useDetailPageContext: () => ({
    collection,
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
    setMapSubsettingCapabilities: mocks.setMapSubsettingCapabilities,
    isSubsettingSupported: () => false,
  }),
}));

// Gridded Data products come from this hook. Each test sets the products.
vi.mock(
  "@/components/map/mapbox/layers/raster-layers/gridded-raster-layer/useGriddedRasterLayer",
  () => ({
    default: () => ({
      hasProducts: mocks.griddedProducts.length > 0,
      loading: false,
      hasDates: mocks.griddedProducts.length > 0,
      layerProps: {
        products: mocks.griddedProducts,
        layerConfig: mocks.griddedProducts[0]?.id ?? "",
      },
      dateSliderKey: "k",
      dateSliderProps: {},
    }),
  })
);
vi.mock(
  "@/components/map/mapbox/layers/raster-layers/gridded-raster-layer/useGriddedLegendRange",
  () => ({ default: () => ({}) })
);

// No Data Density layer, so Gridded Data is the only map layer
vi.mock("@/components/map/mapbox/layers/pmtiles/PMTilesLayer", () => {
  const FakePMTilesLayer = ({
    onSupportChange,
  }: {
    onSupportChange?: (supported: boolean) => void;
  }) => {
    useEffect(() => onSupportChange?.(false), [onSupportChange]);
    return null;
  };
  return { default: FakePMTilesLayer };
});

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
vi.mock(
  "@/components/map/mapbox/controls/menu/BaseMapSwitcher",
  mocks.nullComponent
);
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
vi.mock(
  "@/components/map/mapbox/controls/menu/SpatialSelectionTool",
  mocks.nullComponent
);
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
vi.mock("@/components/common/slider/DateSlider", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  DateSliderPoint: () => null,
}));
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

const renderPanel = () =>
  render(
    <ThemeProvider theme={AppTheme}>
      <MapPanel />
    </ThemeProvider>
  );

// The bounds MapPanel last sent to the download subsetting UI
const lastTimeRangeBounds = () =>
  mocks.setMapSubsettingCapabilities.mock.lastCall?.[0]?.timeRangeBounds;

describe("MapPanel date range bounds", () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.griddedProducts = [];
  });
  afterEach(cleanup);

  it("uses the first and last day of the Gridded Data product", async () => {
    mocks.griddedProducts = [
      {
        id: PRODUCT_ID,
        dates: [
          "2024-01-01T00:00:00Z",
          "2024-06-15T00:00:00Z",
          "2024-12-06T00:00:00Z",
        ],
      },
    ];

    renderPanel();

    await waitFor(() =>
      expect(lastTimeRangeBounds()).toEqual({
        min: "2024-01-01",
        max: "2024-12-06",
      })
    );
  });

  it("uses the collection range when there is no Gridded Data", async () => {
    renderPanel();

    await waitFor(() =>
      expect(lastTimeRangeBounds()).toEqual({
        min: "2002-07-04",
        max: "2024-12-26",
      })
    );
  });
});
