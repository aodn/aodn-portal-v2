import { act, render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import searchReducer from "@/app/store/searchReducer";
import GeoServerLayer from "../GeoServerLayer";
import MapContext from "../../../MapContext";
import { OGCCollection } from "@/app/store/OGCCollectionDefinitions";
import AdminScreenContext from "../../../../../admin/AdminScreenContext";
import {
  GeoserverFieldsResponse,
  MapLayerResponse,
} from "@/app/store/GeoserverDefinitions";
import { MapEventEnum } from "../../../constants";
import * as layerOrder from "../../../layerOrder";

// 1. Use vi.hoisted to ensure this object exists before ANY imports
const mocks = vi.hoisted(() => ({
  axiosInstance: {
    get: vi.fn(),
    post: vi.fn(),
    interceptors: {
      request: { use: vi.fn(), eject: vi.fn() },
      response: { use: vi.fn(), eject: vi.fn() },
    },
  },
}));

// 2. Mock axios - Vitest hoists this, but allows 'mockAxiosInstance' because of its name
vi.mock("axios", async () => {
  const actual: any = await vi.importActual("axios");
  return {
    default: {
      ...actual,
      create: vi.fn(() => mocks.axiosInstance),
      isAxiosError: actual.isAxiosError,
    },
    create: vi.fn(() => mocks.axiosInstance),
    isAxiosError: actual.isAxiosError,
    HttpStatusCode: actual.HttpStatusCode,
  };
});

// Mock mapbox-gl
vi.mock("mapbox-gl", () => ({
  Popup: vi.fn(function () {
    return {
      setLngLat: vi.fn().mockReturnThis(),
      setDOMContent: vi.fn().mockReturnThis(),
      addTo: vi.fn().mockReturnThis(),
      remove: vi.fn(),
    };
  }),
  MercatorCoordinate: {
    fromLngLat: () => ({ x: 0.5, y: 0.5 }),
  },
}));

describe("GeoServerLayer", () => {
  let mockMap: any;
  let store: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mockMap = {
      getContainer: () => ({ id: "test-map" }),
      getSource: vi.fn(),
      addSource: vi.fn(),
      getLayer: vi.fn(),
      addLayer: vi.fn(),
      removeLayer: vi.fn(),
      on: vi.fn(),
      off: vi.fn(),
      once: (a: MapEventEnum, b: any) => a === MapEventEnum.IDLE && b(),
      isStyleLoaded: vi.fn().mockReturnValue(true),
      getCanvas: () => ({ width: 800, height: 600 }),
      getBounds: () => ({ toArray: () => [[0, 0, 0, 0]] }),
      getLayoutProperty: vi.fn(),
      setLayoutProperty: vi.fn(),
    };

    store = configureStore({
      reducer: { search: searchReducer },
      middleware: (getDefaultMiddleware) =>
        getDefaultMiddleware({ serializableCheck: false }),
    });
  });

  const renderComponent = (props: any = {}) => {
    const collection = Object.assign(new OGCCollection(), {
      id: "test-uuid",
    });
    collection.getWMSLinks = vi
      .fn()
      .mockReturnValue([
        { title: "WMS Layer", href: "https://test.com?layers=test_layer" },
      ]);

    return render(
      <Provider store={store}>
        <AdminScreenContext.Provider
          value={{ enableGeoServerWhiteList: false } as any}
        >
          <MapContext.Provider
            value={{ map: mockMap, setLoading: vi.fn() } as any}
          >
            <GeoServerLayer
              visible={true}
              collection={collection}
              onWMSAvailabilityChange={vi.fn()}
              onWmsLayerChange={vi.fn()}
              setTimeSliderSupport={vi.fn()}
              setDrawRectSupportSupport={vi.fn()}
              setDiscreteTimeSliderValues={vi.fn()}
              setWmsFields={vi.fn()}
              {...props}
            />
          </MapContext.Provider>
        </AdminScreenContext.Provider>
      </Provider>
    );
  };

  it("sends CSS pixel size when the canvas backing store is retina", async () => {
    mockMap.getCanvas = () => ({
      width: 1928,
      height: 1176,
      clientWidth: 964,
      clientHeight: 588,
    });
    mockMap.getBounds = () => ({
      getSouthWest: () => ({ lng: 144.82, lat: -38.21 }),
      getNorthEast: () => ({ lng: 145.31, lat: -37.98 }),
    });
    mocks.axiosInstance.get.mockImplementation((url: string) => {
      if (url.includes("wms_layers")) {
        return Promise.resolve({
          data: [{ name: "test_layer", title: "Test Layer", queryable: "0" }],
        });
      }
      if (url.includes("wms_fields")) {
        return Promise.resolve({ data: [] });
      }
      return Promise.resolve({ data: {} });
    });

    renderComponent();

    const click = mockMap.on.mock.calls
      .filter((call: unknown[]) => call[0] === MapEventEnum.CLICK)
      .at(-1)?.[1] as (event: { point: { x: number; y: number } }) => void;

    act(() => {
      click({ point: { x: 474.4, y: 29.2 } });
    });

    await waitFor(() => {
      expect(mocks.axiosInstance.get).toHaveBeenCalledWith(
        expect.stringContaining("wms_map_feature"),
        expect.objectContaining({
          params: expect.objectContaining({
            width: 964,
            height: 588,
            x: 474,
            y: 29,
          }),
        })
      );
    });
  });

  describe("phone tap", () => {
    type Point = { x: number; y: number };

    beforeEach(() => {
      mockMap.getCanvas = () => ({
        width: 800,
        height: 600,
        clientWidth: 800,
        clientHeight: 600,
      });
      mockMap.getBounds = () => ({
        getSouthWest: () => ({ lng: 144.82, lat: -38.21 }),
        getNorthEast: () => ({ lng: 145.31, lat: -37.98 }),
      });
      mocks.axiosInstance.get.mockImplementation((url: string) => {
        if (url.includes("wms_layers")) {
          return Promise.resolve({
            data: [{ name: "test_layer", title: "Test Layer", queryable: "0" }],
          });
        }
        if (url.includes("wms_fields")) {
          return Promise.resolve({ data: [] });
        }
        return Promise.resolve({ data: {} });
      });
    });

    const getHandler = (event: string) =>
      mockMap.on.mock.calls
        .filter((call: unknown[]) => call[0] === event)
        .at(-1)?.[1] as (event: object) => void;

    const touch = (event: string, point: Point) =>
      getHandler(event)({
        points: [point],
        point,
        lngLat: { lng: 145, lat: -38 },
      });

    const featureCalls = () =>
      mocks.axiosInstance.get.mock.calls.filter((call: unknown[]) =>
        String(call[0]).includes("wms_map_feature")
      );

    it("opens the popup on a tap", async () => {
      renderComponent();

      act(() => {
        touch("touchstart", { x: 100, y: 100 });
        // A finger moves a little during a tap.
        touch("touchend", { x: 105, y: 103 });
      });

      await waitFor(() => {
        expect(featureCalls()).toHaveLength(1);
      });
      expect(featureCalls()[0][1].params).toEqual(
        expect.objectContaining({ x: 105, y: 103 })
      );
    });

    it("ignores a pan", async () => {
      renderComponent();

      act(() => {
        // The finger moves far, so this is a pan.
        touch("touchstart", { x: 100, y: 100 });
        touch("touchend", { x: 160, y: 100 });
        // A real tap after the pan.
        touch("touchstart", { x: 300, y: 200 });
        touch("touchend", { x: 300, y: 200 });
      });

      await waitFor(() => {
        expect(featureCalls()).toHaveLength(1);
      });
      expect(featureCalls()[0][1].params).toEqual(
        expect.objectContaining({ x: 300, y: 200 })
      );
    });

    it("skips the click that follows a tap", async () => {
      renderComponent();

      act(() => {
        touch("touchstart", { x: 100, y: 100 });
        touch("touchend", { x: 100, y: 100 });
        getHandler(MapEventEnum.CLICK)({
          point: { x: 100, y: 100 },
          lngLat: { lng: 145, lat: -38 },
        });
      });

      await waitFor(() => {
        expect(featureCalls()).toHaveLength(1);
      });
    });
  });

  it("should fetch layers and fields and add mapbox layer", async () => {
    mocks.axiosInstance.get.mockImplementation((url: string) => {
      if (url.includes("wms_layers")) {
        return Promise.resolve({
          data: [{ name: "test_layer", title: "Test Layer" }],
        });
      }
      if (url.includes("wms_fields")) {
        return Promise.resolve({ data: [{ type: "dateTime" }] });
      }
      return Promise.resolve({ data: [] });
    });

    const onWMSAvailabilityChange = vi.fn();
    const onLayerChange = vi.fn();
    const setDiscreteTimeSliderValues = vi.fn();

    renderComponent({
      onWMSAvailabilityChange,
      onLayerChange,
      setDiscreteTimeSliderValues,
    });

    await waitFor(() => {
      expect(mocks.axiosInstance.get).toHaveBeenCalledWith(
        expect.stringContaining("wms_layers"),
        expect.anything()
      );
      expect(onWMSAvailabilityChange).toHaveBeenCalledWith(true);
      expect(onLayerChange).toHaveBeenCalledWith("test_layer");
      expect(setDiscreteTimeSliderValues).toHaveBeenCalledWith(null);
    });

    await waitFor(() => {
      expect(mockMap.addLayer).toHaveBeenCalledWith({
        id: "test-map-geo-server-layer-tile",
        type: "raster",
        source: "test-map-geo-server-layer-source",
        paint: {
          "raster-opacity": 0.6,
        },
        layout: {
          visibility: "none",
        },
      });
    });
  });

  it("adds the WMS raster layer through addRasterDataLayer, not addDataLayer", async () => {
    mocks.axiosInstance.get.mockImplementation((url: string) => {
      if (url.includes("wms_layers")) {
        return Promise.resolve({
          data: [{ name: "test_layer", title: "Test Layer" }],
        });
      }
      if (url.includes("wms_fields")) {
        return Promise.resolve({ data: [{ type: "dateTime" }] });
      }
      return Promise.resolve({ data: [] });
    });
    const rasterSpy = vi.spyOn(layerOrder, "addRasterDataLayer");
    const dataSpy = vi.spyOn(layerOrder, "addDataLayer");

    renderComponent();

    await waitFor(() => {
      expect(rasterSpy).toHaveBeenCalled();
    });
    expect(rasterSpy.mock.calls[0][1]).toEqual(
      expect.objectContaining({
        id: "test-map-geo-server-layer-tile",
        type: "raster",
        source: "test-map-geo-server-layer-source",
      })
    );
    expect(dataSpy).not.toHaveBeenCalled();
  });

  it("should handle 404 on fields by falling back", () => {
    mocks.axiosInstance.get.mockImplementation((url: string) => {
      if (url.includes("wms_layers")) {
        return Promise.resolve({
          data: [
            {
              name: "fallback",
              title: "Fallback",
              queryable: "0",
            } as MapLayerResponse,
          ],
        });
      }
      if (url.includes("wms_fields")) {
        return Promise.reject({
          response: { status: 404, data: { message: "Not found" } },
          isAxiosError: true,
        });
      }
      return Promise.resolve({ data: [] });
    });

    const onWMSAvailabilityChange = vi.fn();
    const onLayerChange = vi.fn();

    renderComponent({
      onWMSAvailabilityChange,
      onLayerChange,
    });

    return waitFor(() => {
      expect(onWMSAvailabilityChange).toHaveBeenCalledWith(true);
      expect(onLayerChange).toHaveBeenCalledWith("fallback");
    });
  });

  it("should handle metadata with ncWmsLayerInfo and set discrete time slider values", async () => {
    const ncWmsLayerInfo = {
      units: "kelvin",
      bbox: [-180, -77.48999786376953, 180, -27.510000228881836],
      palettes: [
        "rainbow",
        "occam",
        "redblue",
        "ncview",
        "sst_36",
        "greyscale",
        "occam_pastel-30",
        "alg2",
        "ferret",
        "alg",
      ],
      defaultPalette: "rainbow",
      scaleRange: [268, 310],
      datesWithData: {
        "1992": {
          "2": [23, 24, 25, 26, 29, 30, 31, 21],
          "5": [1, 3, 4, 5, 6],
        },
      },
      numColorBands: 253,
      supportedStyles: ["boxfill", "contour"],
      moreInfo: "",
      timeAxisUnits: "unknown",
      nearestTimeIso: "2025-06-06T11:10:00.000Z",
      logScaling: false,
    };
    const data = [
      {
        name: "single",
        title: "Single",
        queryable: "0",
        ncWmsLayerInfo: ncWmsLayerInfo,
      } as MapLayerResponse,
    ];

    mocks.axiosInstance.get.mockImplementation((url: string) => {
      if (url.includes("wms_layers")) {
        return Promise.resolve({
          data: data,
        });
      }
      if (url.includes("wms_fields")) {
        return Promise.resolve({
          data: [{ type: "dateTime" } as unknown as GeoserverFieldsResponse],
        });
      }
      return Promise.resolve({ data: [] });
    });

    const onWMSAvailabilityChange = vi.fn();
    const onLayerChange = vi.fn();
    const setDiscreteTimeSliderValues = vi.fn();

    renderComponent({
      onWMSAvailabilityChange,
      onLayerChange,
      setDiscreteTimeSliderValues,
    });

    await waitFor(() => {
      expect(onWMSAvailabilityChange).toHaveBeenCalledWith(true);
      expect(onLayerChange).toHaveBeenCalledWith("single");
    });
  });

  it("should call set discrete time slider with expect value", () => {
    mocks.axiosInstance.get.mockImplementation((url: string) => {
      if (url.includes("wms_layers")) {
        return Promise.resolve({
          data: [
            {
              name: "test_with_discrete",
              title: "Test Layer",
              ncWmsLayerInfo: {},
            },
          ],
        });
      } else if (url.includes("wms_fields")) {
        return Promise.resolve({ data: [{ type: "dateTime" }] });
      } else if (url.includes("wfs_field_value")) {
        return Promise.resolve({
          data: {
            time: ["2022-10-12T00:00:00.000Z", "2022-10-13T00:00:00.000Z"],
          },
        });
      }
      return Promise.resolve({ data: [] });
    });

    const onWMSAvailabilityChange = vi.fn();
    const onWmsLayerChange = vi.fn();
    const setDiscreteTimeSliderValues = vi.fn();
    // In real case, it is a useState but we cannot have useState in vitest, so we define
    // a function that do the same actio as useState function update.
    const setWmsFields = vi.fn().mockImplementation((updater) => {
      if (typeof updater === "function") {
        const prev = [{ name: "time" }]; // fake previous state
        updater(prev); // run the updater
      }
    });

    renderComponent({
      onWMSAvailabilityChange,
      onWmsLayerChange,
      setDiscreteTimeSliderValues,
      setWmsFields,
      geoServerLayerConfig: { uuid: "test-uuid" },
    });

    return waitFor(() => {
      expect(mocks.axiosInstance.get).toHaveBeenCalledWith(
        expect.stringContaining("wms_layers"),
        expect.anything()
      );
      expect(setDiscreteTimeSliderValues).toHaveBeenCalledWith(
        new Map([["test_with_discrete", [1665532800000, 1665619200000]]])
      );
    });
  });

  it("should sort discrete time slider values oldest to newest", () => {
    // The endpoint returns the times in no order, and in a different order on
    // every call, so the newest time has to be sorted to the end.
    mocks.axiosInstance.get.mockImplementation((url: string) => {
      if (url.includes("wms_layers")) {
        return Promise.resolve({
          data: [
            {
              name: "test_with_discrete",
              title: "Test Layer",
              ncWmsLayerInfo: {},
            },
          ],
        });
      } else if (url.includes("wms_fields")) {
        return Promise.resolve({ data: [{ type: "dateTime" }] });
      } else if (url.includes("wfs_field_value")) {
        return Promise.resolve({
          data: {
            time: [
              "2022-10-13T00:00:00.000Z",
              "2022-10-11T00:00:00.000Z",
              "2022-10-14T00:00:00.000Z",
              "2022-10-12T00:00:00.000Z",
            ],
          },
        });
      }
      return Promise.resolve({ data: [] });
    });

    const setDiscreteTimeSliderValues = vi.fn();

    renderComponent({
      setDiscreteTimeSliderValues,
      geoServerLayerConfig: { uuid: "test-uuid" },
    });

    return waitFor(() => {
      expect(setDiscreteTimeSliderValues).toHaveBeenCalledWith(
        new Map([
          [
            "test_with_discrete",
            [1665446400000, 1665532800000, 1665619200000, 1665705600000],
          ],
        ])
      );
    });
  });
});
