import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { Provider } from "react-redux";
import { useParams } from "react-router-dom";
import store from "@/app/store/store";
import { OGCCollection } from "@/app/store/OGCCollectionDefinitions";
import MapContext from "@/components/map/mapbox/MapContext";
import { DetailPageProvider } from "@/pages/detail-page/context/detail-page-provider";
import PMTilesHexLayer, { PMTILE_LAYERS } from "../PMTilesLayer";
import { DENSITY_COLOR_BANDS } from "../Common";

vi.mock("mapbox-gl", () => ({}));

vi.mock("react-router-dom", async () => ({
  ...(await vi.importActual("react-router-dom")),
  useParams: vi.fn(),
}));

vi.mock("../Common", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  probePmtilesMetadata: vi.fn(() => Promise.resolve(null)),
}));

const collection = {
  id: "b2548767-514f-4a31-b65e-36bb894382d5",
  getAllCOKeys: () => [],
  getCODatasetLabel: () => "",
  getAllParquetKeys: () => [],
} as unknown as OGCCollection;

// Any map method not listed is a no-op, so only the tone path is exercised.
const createMap = (hasSource: boolean) => {
  const setPaintProperty = vi.fn();
  const methods: Record<string, unknown> = {
    getSource: () => (hasSource ? {} : undefined),
    getLayer: () => ({}),
    setPaintProperty,
    setFilter: vi.fn(),
    getZoom: () => 0,
    getContainer: () => ({ id: "map" }),
  };
  const map = new Proxy(methods, {
    get: (target, prop: string) => target[prop] ?? vi.fn(),
  });
  return { map, setPaintProperty };
};

type Tone = "light" | "dark";

const renderLayer = (map: unknown, tone: Tone) => {
  const ui = (baseMapTone: Tone) => (
    <Provider store={store}>
      <DetailPageProvider>
        <MapContext.Provider value={{ map } as never}>
          <PMTilesHexLayer
            collection={collection}
            visible
            layerConfig=""
            baseMapTone={baseMapTone}
          />
        </MapContext.Provider>
      </DetailPageProvider>
    </Provider>
  );
  const view = render(ui(tone));
  return { rerender: (next: Tone) => view.rerender(ui(next)) };
};

const fillColorCalls = (setPaintProperty: ReturnType<typeof vi.fn>) =>
  setPaintProperty.mock.calls
    .filter(([, prop]) => prop === "fill-color")
    .map(([layerId, , value]) => ({ layerId, json: JSON.stringify(value) }));

describe("PMTilesHexLayer baseMapTone", () => {
  beforeEach(() => {
    window.scrollTo = vi.fn();
    vi.mocked(useParams).mockReturnValue({});
  });

  afterEach(cleanup);

  it("repaints every hex band when the tone changes", () => {
    const { map, setPaintProperty } = createMap(true);
    const view = renderLayer(map, "light");
    setPaintProperty.mockClear();

    view.rerender("dark");

    const calls = fillColorCalls(setPaintProperty);
    expect(calls.map((c) => c.layerId)).toEqual(PMTILE_LAYERS.map((l) => l.id));
    for (const { json } of calls) {
      expect(json).toContain(DENSITY_COLOR_BANDS.dark[0].color);
      expect(json).not.toContain(DENSITY_COLOR_BANDS.light[0].color);
    }
  });

  it("does not repaint when the tone is unchanged", () => {
    const { map, setPaintProperty } = createMap(true);
    const view = renderLayer(map, "dark");
    setPaintProperty.mockClear();

    view.rerender("dark");

    expect(fillColorCalls(setPaintProperty)).toHaveLength(0);
  });

  it("skips the repaint while the PMTiles source is not on the map", () => {
    const { map, setPaintProperty } = createMap(false);
    const view = renderLayer(map, "light");
    setPaintProperty.mockClear();

    view.rerender("dark");

    expect(setPaintProperty).not.toHaveBeenCalled();
  });
});
