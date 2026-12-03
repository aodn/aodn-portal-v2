import { describe, expect, it, vi } from "vitest";
import type { Map as MapboxMap } from "mapbox-gl";
import {
  addDataLayer,
  addMenuOverlayLayer,
  addRasterDataLayer,
  ensureMenuOverlayLayersOnTop,
  getDataLayerBeforeId,
  getFirstBaseLabelLayerId,
  getFirstDrawLayerId,
  getFirstMenuOverlayLayerId,
  getMenuOverlayBeforeId,
  getRasterDataLayerBeforeId,
  isMenuOverlayLayerId,
} from "../layerOrder";

const makeMap = (
  layerIds: string[],
  specs: Record<string, object> = {}
): MapboxMap => {
  const layers = layerIds.map((id) => ({ id, ...specs[id] }));
  return {
    getStyle: () => ({ layers }),
    getLayer: (id: string) => (layerIds.includes(id) ? { id } : undefined),
    addLayer: vi.fn(),
    moveLayer: vi.fn(),
  } as unknown as MapboxMap;
};

describe("layerOrder", () => {
  describe("isMenuOverlayLayerId", () => {
    it("matches static, world, and selected-area layers", () => {
      expect(
        isMenuOverlayLayerId("static-geojson-result-map-layer-marine-parks")
      ).toBe(true);
      expect(
        isMenuOverlayLayerId("static-geojson-result-map-label-marine-parks")
      ).toBe(true);
      expect(
        isMenuOverlayLayerId("mapbox-world-country-boundaries-layer")
      ).toBe(true);
      expect(
        isMenuOverlayLayerId("mapbox-world-country-undisputed-country-label")
      ).toBe(true);
      expect(isMenuOverlayLayerId("selected-area-layer")).toBe(true);
      expect(isMenuOverlayLayerId("selected-area-label-layer")).toBe(true);
    });

    it("does not match data or draw layers", () => {
      expect(isMenuOverlayLayerId("cluster-layer")).toBe(false);
      expect(isMenuOverlayLayerId("pmtiles-density-layer")).toBe(false);
      expect(isMenuOverlayLayerId("gl-draw-polygon-fill.cold")).toBe(false);
    });
  });

  describe("beforeId helpers", () => {
    it("finds first menu overlay and draw layer", () => {
      const map = makeMap([
        "base",
        "cluster-layer",
        "static-geojson-m-layer-x",
        "mapbox-world-country-boundaries-layer",
        "gl-draw-polygon-fill.cold",
      ]);

      expect(getFirstMenuOverlayLayerId(map)).toBe("static-geojson-m-layer-x");
      expect(getFirstDrawLayerId(map)).toBe("gl-draw-polygon-fill.cold");
      expect(getDataLayerBeforeId(map)).toBe("static-geojson-m-layer-x");
      expect(getMenuOverlayBeforeId(map)).toBe("gl-draw-polygon-fill.cold");
    });

    it("uses draw layer as data beforeId when no menu overlay exists", () => {
      const map = makeMap(["cluster-layer", "gl-draw-polygon-fill.cold"]);
      expect(getDataLayerBeforeId(map)).toBe("gl-draw-polygon-fill.cold");
      expect(getMenuOverlayBeforeId(map)).toBe("gl-draw-polygon-fill.cold");
    });

    it("returns undefined when stack is empty of overlays/draw", () => {
      const map = makeMap(["cluster-layer"]);
      expect(getDataLayerBeforeId(map)).toBeUndefined();
      expect(getMenuOverlayBeforeId(map)).toBeUndefined();
    });
  });

  describe("addDataLayer / addMenuOverlayLayer", () => {
    it("inserts data layers before the first menu overlay", () => {
      const map = makeMap([
        "cluster-layer",
        "static-geojson-m-layer-x",
        "gl-draw-polygon-fill.cold",
      ]);
      const layer = { id: "heatmap-layer", type: "heatmap" as const };

      addDataLayer(map, layer as any);

      expect(map.addLayer).toHaveBeenCalledWith(
        layer,
        "static-geojson-m-layer-x"
      );
    });

    it("inserts menu overlay layers before draw tools", () => {
      const map = makeMap([
        "cluster-layer",
        "static-geojson-m-layer-x",
        "gl-draw-polygon-fill.cold",
      ]);
      const layer = {
        id: "mapbox-world-country-boundaries-layer",
        type: "fill" as const,
      };

      addMenuOverlayLayer(map, layer as any);

      expect(map.addLayer).toHaveBeenCalledWith(
        layer,
        "gl-draw-polygon-fill.cold"
      );
    });

    it("adds at top when no beforeId is available", () => {
      const map = makeMap(["cluster-layer"]);
      const layer = { id: "new-data", type: "circle" as const };

      addDataLayer(map, layer as any);

      expect(map.addLayer).toHaveBeenCalledWith(layer);
    });
  });

  describe("ensureMenuOverlayLayersOnTop", () => {
    it("moves menu overlays below draw layers", () => {
      const map = makeMap([
        "static-geojson-m-layer-x",
        "static-geojson-m-label-x",
        "gl-draw-polygon-fill.cold",
      ]);

      ensureMenuOverlayLayersOnTop(map);

      expect(map.moveLayer).toHaveBeenCalledWith(
        "static-geojson-m-layer-x",
        "gl-draw-polygon-fill.cold"
      );
      expect(map.moveLayer).toHaveBeenCalledWith(
        "static-geojson-m-label-x",
        "gl-draw-polygon-fill.cold"
      );
    });

    it("moves menu overlays to top when no draw layers", () => {
      const map = makeMap(["cluster-layer", "static-geojson-m-layer-x"]);

      ensureMenuOverlayLayersOnTop(map);

      expect(map.moveLayer).toHaveBeenCalledWith("static-geojson-m-layer-x");
    });

    it("no-ops when there are no menu overlays", () => {
      const map = makeMap(["cluster-layer"]);
      ensureMenuOverlayLayersOnTop(map);
      expect(map.moveLayer).not.toHaveBeenCalled();
    });
  });

  describe("addRasterDataLayer", () => {
    const specs = {
      land: { type: "background" },
      "road-label": { type: "symbol", source: "composite" },
      "country-label": { type: "symbol", source: "composite" },
      "cluster-count": { type: "symbol", source: "cluster-source" },
    };
    const layer = { id: "gridded", type: "raster" as const };

    it("finds the first base map label layer, ignoring app symbol layers", () => {
      const map = makeMap(
        ["land", "cluster-count", "road-label", "country-label"],
        specs
      );
      expect(getFirstBaseLabelLayerId(map)).toBe("road-label");
    });

    it("inserts below the base map labels", () => {
      const map = makeMap(
        [
          "land",
          "road-label",
          "country-label",
          "static-geojson-m-layer-x",
          "gl-draw-polygon-fill.cold",
        ],
        specs
      );

      addRasterDataLayer(map, layer as any);

      expect(map.addLayer).toHaveBeenCalledWith(layer, "road-label");
    });

    it("falls back to the data layer position when the base has no labels", () => {
      const map = makeMap(
        ["land", "static-geojson-m-layer-x", "gl-draw-polygon-fill.cold"],
        specs
      );

      addRasterDataLayer(map, layer as any);

      expect(map.addLayer).toHaveBeenCalledWith(
        layer,
        "static-geojson-m-layer-x"
      );
    });

    describe("getRasterDataLayerBeforeId", () => {
      it("prefers the base label over a menu overlay and draw layer", () => {
        const map = makeMap(
          [
            "land",
            "road-label",
            "static-geojson-m-layer-x",
            "gl-draw-polygon-fill.cold",
          ],
          specs
        );
        expect(getDataLayerBeforeId(map)).toBe("static-geojson-m-layer-x");
        expect(getRasterDataLayerBeforeId(map)).toBe("road-label");
      });

      it("prefers the base label even when an overlay sits lower in the style", () => {
        const map = makeMap(
          ["land", "static-geojson-m-layer-x", "road-label"],
          specs
        );
        expect(getDataLayerBeforeId(map)).toBe("static-geojson-m-layer-x");
        expect(getRasterDataLayerBeforeId(map)).toBe("road-label");
      });

      it("uses the data layer beforeId when there are no base labels", () => {
        const map = makeMap(
          ["land", "static-geojson-m-layer-x", "gl-draw-polygon-fill.cold"],
          specs
        );
        expect(getRasterDataLayerBeforeId(map)).toBe(
          "static-geojson-m-layer-x"
        );
      });
    });

    it("adds at top when there are no labels, overlays or draw layers", () => {
      const map = makeMap(["land"], specs);
      addRasterDataLayer(map, layer as any);
      expect(map.addLayer).toHaveBeenCalledWith(layer);
    });
  });
});
