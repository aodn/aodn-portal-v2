import { afterEach, describe, expect, it, vi } from "vitest";
import { configureStore } from "@reduxjs/toolkit";
import {
  fetchGriddedTileManifest,
  fetchGriddedTilePointValue,
  ogcAxiosWithRetry,
} from "../searchReducer";

const POINT_TEMPLATE =
  "/api/v1/ogc/ext/tiles/collections/uuid-2/data_tiles/point" +
  "?variable=a%2Bb&datetime={datetime}&lat={lat}&lon={lon}";
const MANIFEST_TEMPLATE =
  "/api/v1/ogc/ext/tiles/collections/uuid-2/manifest?datetime={datetime}";
const DATETIME = "2024-01-01T00:00:00Z";

// ErrorResponse is an Error subclass, which the serializable check would flag.
const createStore = () =>
  configureStore({
    reducer: (state = {}) => state,
    middleware: (getDefault) => getDefault({ serializableCheck: false }),
  });

describe("fetchGriddedTilePointValue", () => {
  afterEach(() => vi.restoreAllMocks());

  it("fills the template and requests it without the instance baseURL", async () => {
    const response = { lat: -44.27, lon: 132, variables: {} };
    const spy = vi
      .spyOn(ogcAxiosWithRetry, "get")
      .mockResolvedValue({ data: response } as any);

    const result = await createStore().dispatch(
      fetchGriddedTilePointValue({
        pointTemplate: POINT_TEMPLATE,
        datetime: DATETIME,
        lat: -44.27,
        lon: 132,
      }) as any
    );

    // The template is already rooted at /api/v1, and %2B is kept verbatim.
    expect(spy).toHaveBeenCalledWith(
      "/api/v1/ogc/ext/tiles/collections/uuid-2/data_tiles/point" +
        "?variable=a%2Bb&datetime=2024-01-01T00:00:00Z&lat=-44.27&lon=132",
      expect.objectContaining({
        baseURL: "",
        signal: expect.any(AbortSignal),
      })
    );
    expect(result.payload).toEqual(response);
  });

  it("forwards the caller's retry options to axios-retry", async () => {
    const spy = vi
      .spyOn(ogcAxiosWithRetry, "get")
      .mockResolvedValue({ data: {} } as any);
    const retryCondition = vi.fn();

    await createStore().dispatch(
      fetchGriddedTilePointValue({
        pointTemplate: POINT_TEMPLATE,
        datetime: DATETIME,
        lat: 0,
        lon: 0,
        retryCondition,
      }) as any
    );

    expect(spy.mock.calls[0][1]).toMatchObject({
      "axios-retry": { retryCondition },
    });
  });

  it.each([
    ["no template", { pointTemplate: "", datetime: DATETIME }],
    ["no datetime", { pointTemplate: POINT_TEMPLATE, datetime: "" }],
  ])(
    "rejects with 400 and sends no request when there is %s",
    async (_, partial) => {
      const spy = vi.spyOn(ogcAxiosWithRetry, "get");

      const result = await createStore().dispatch(
        fetchGriddedTilePointValue({ ...partial, lat: 0, lon: 0 }) as any
      );

      expect(result.type).toBe(
        "griddedTiles/fetchGriddedTilePointValue/rejected"
      );
      expect(result.payload).toMatchObject({
        statusCode: 400,
        message: "Missing point template or datetime",
      });
      expect(spy).not.toHaveBeenCalled();
    }
  );
});

describe("fetchGriddedTileManifest", () => {
  afterEach(() => vi.restoreAllMocks());

  it("fills the template and requests it without the instance baseURL", async () => {
    const manifest = { valueRange: [0, 1], valueUnit: "m" };
    const spy = vi
      .spyOn(ogcAxiosWithRetry, "get")
      .mockResolvedValue({ data: manifest } as any);

    const result = await createStore().dispatch(
      fetchGriddedTileManifest({
        manifestTemplate: MANIFEST_TEMPLATE,
        datetime: DATETIME,
      }) as any
    );

    expect(spy).toHaveBeenCalledWith(
      "/api/v1/ogc/ext/tiles/collections/uuid-2/manifest" +
        "?datetime=2024-01-01T00:00:00Z",
      expect.objectContaining({
        baseURL: "",
        signal: expect.any(AbortSignal),
      })
    );
    expect(result.payload).toEqual(manifest);
  });

  it("forwards the caller's retry options to axios-retry", async () => {
    const spy = vi
      .spyOn(ogcAxiosWithRetry, "get")
      .mockResolvedValue({ data: {} } as any);
    const retryCondition = vi.fn();

    await createStore().dispatch(
      fetchGriddedTileManifest({
        manifestTemplate: MANIFEST_TEMPLATE,
        datetime: DATETIME,
        retryCondition,
      }) as any
    );

    expect(spy.mock.calls[0][1]).toMatchObject({
      "axios-retry": { retryCondition },
    });
  });

  it.each([
    ["no template", { manifestTemplate: "", datetime: DATETIME }],
    ["no datetime", { manifestTemplate: MANIFEST_TEMPLATE, datetime: "" }],
  ])(
    "rejects with 400 and sends no request when there is %s",
    async (_, request) => {
      const spy = vi.spyOn(ogcAxiosWithRetry, "get");

      const result = await createStore().dispatch(
        fetchGriddedTileManifest(request) as any
      );

      expect(result.type).toBe(
        "griddedTiles/fetchGriddedTileManifest/rejected"
      );
      expect(result.payload).toMatchObject({
        statusCode: 400,
        message: "Missing manifest template or datetime",
      });
      expect(spy).not.toHaveBeenCalled();
    }
  );
});
