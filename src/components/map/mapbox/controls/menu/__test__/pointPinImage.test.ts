import { afterEach, describe, expect, it, vi } from "vitest";
import type { Map as MapboxMap } from "mapbox-gl";
import {
  addMissingPointPinImage,
  createPointPinImage,
  POINT_PIN_IMAGE_ID,
} from "@/components/map/mapbox/controls/menu/pointPinImage";

const createMap = (hasImage = false) =>
  ({
    hasImage: vi.fn(() => hasImage),
    addImage: vi.fn(),
  }) as unknown as MapboxMap;

// jsdom has no canvas drawing, so give it a fake one
const stubCanvas = () => {
  vi.stubGlobal("Path2D", class {});
  const ctx = {
    translate: vi.fn(),
    scale: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    getImageData: vi.fn((_x, _y, width, height) => ({ width, height })),
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    ctx as unknown as RenderingContext
  );
};

describe("pointPinImage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("gives no image when canvas drawing is not available", () => {
    expect(createPointPinImage()).toBeNull();
  });

  it("adds the pin at 2x when the map asks for it", () => {
    stubCanvas();
    const map = createMap();

    addMissingPointPinImage(map, POINT_PIN_IMAGE_ID);

    expect(map.addImage).toHaveBeenCalledExactlyOnceWith(
      POINT_PIN_IMAGE_ID,
      expect.objectContaining({ width: expect.any(Number) }),
      { pixelRatio: 2 }
    );
  });

  it("skips other images and a pin that is already there", () => {
    stubCanvas();
    const emptyMap = createMap();
    const mapWithPin = createMap(true);

    addMissingPointPinImage(emptyMap, "some-other-icon");
    addMissingPointPinImage(mapWithPin, POINT_PIN_IMAGE_ID);

    expect(emptyMap.addImage).not.toHaveBeenCalled();
    expect(mapWithPin.addImage).not.toHaveBeenCalled();
  });
});
