import {
  combineBBoxesToMultiPolygon,
  combineToMultiPolygon,
  isValidPointFeature,
  isValidPolygonFeature,
  isValidSelectionFeature,
} from "../GeoJsonUtils";
import { MultiPolygon } from "geojson";

describe("combineBBoxesToMultiPolygon", () => {
  it("should combine multiple bounding boxes into a MultiPolygon", () => {
    const bboxes: [number, number, number, number][] = [
      [100.0, 0.0, 101.0, 1.0],
      [102.0, 2.0, 103.0, 3.0],
    ];
    const expected: MultiPolygon = {
      type: "MultiPolygon",
      coordinates: [
        [
          [
            [100.0, 0.0],
            [101.0, 0.0],
            [101.0, 1.0],
            [100.0, 1.0],
            [100.0, 0.0],
          ],
        ],
        [
          [
            [102.0, 2.0],
            [103.0, 2.0],
            [103.0, 3.0],
            [102.0, 3.0],
            [102.0, 2.0],
          ],
        ],
      ],
    };
    const result = combineBBoxesToMultiPolygon(bboxes);
    expect(result).toEqual(expected);
  });

  it("should handle an empty array of bounding boxes", () => {
    const bboxes: [number, number, number, number][] = [];
    const expected: MultiPolygon = {
      type: "MultiPolygon",
      coordinates: [],
    };
    const result = combineBBoxesToMultiPolygon(bboxes);
    expect(result).toEqual(expected);
  });

  it("should handle a single bounding box", () => {
    const bboxes: [number, number, number, number][] = [
      [100.0, 0.0, 101.0, 1.0],
    ];
    const expected: MultiPolygon = {
      type: "MultiPolygon",
      coordinates: [
        [
          [
            [100.0, 0.0],
            [101.0, 0.0],
            [101.0, 1.0],
            [100.0, 1.0],
            [100.0, 0.0],
          ],
        ],
      ],
    };
    const result = combineBBoxesToMultiPolygon(bboxes);
    expect(result).toEqual(expected);
  });
});

describe("combineToMultiPolygon", () => {
  it("should combine bboxes and freeform polygons into one MultiPolygon", () => {
    const result = combineToMultiPolygon(
      [[100, 0, 101, 1]],
      [
        [
          [110, 10],
          [120, 10],
          [120, 20],
          [110, 10],
        ],
      ]
    );

    expect(result.type).toBe("MultiPolygon");
    expect(result.coordinates).toHaveLength(2);
  });

  it("should auto-close an unclosed polygon ring", () => {
    const unclosed: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 10],
    ];

    const result = combineToMultiPolygon([], [unclosed]);
    const ring = result.coordinates[0][0];

    expect(ring[ring.length - 1]).toEqual(ring[0]);
  });

  it("should not duplicate closing coord on an already-closed ring", () => {
    const closed: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 0],
    ];

    const result = combineToMultiPolygon([], [closed]);
    const ring = result.coordinates[0][0];

    expect(ring).toHaveLength(4);
    expect(ring).toEqual(closed);
  });

  it("should return empty coordinates when both inputs are empty", () => {
    const result = combineToMultiPolygon([], []);

    expect(result).toEqual({ type: "MultiPolygon", coordinates: [] });
  });
});

describe("isValidPolygonFeature", () => {
  it("should return false for null, undefined, or missing geometry", () => {
    expect(isValidPolygonFeature(null)).toBe(false);
    expect(isValidPolygonFeature({})).toBe(false);
    expect(isValidPolygonFeature({ geometry: null })).toBe(false);
  });

  it("should return false for empty or degenerate coordinates", () => {
    expect(
      isValidPolygonFeature({
        type: "Feature",
        geometry: { type: "Polygon", coordinates: [[]] },
      })
    ).toBe(false);

    expect(
      isValidPolygonFeature({
        type: "Feature",
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [140, -35],
              [140, -35],
              [140, -35],
              [140, -35],
            ],
          ],
        },
      })
    ).toBe(false);

    expect(
      isValidPolygonFeature({
        type: "Feature",
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [140, -35],
              [145, -35],
              [145, -35],
              [140, -35],
            ],
          ],
        },
      })
    ).toBe(false);
  });

  it("should return true for valid 2D polygon features", () => {
    expect(
      isValidPolygonFeature({
        type: "Feature",
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [140, -35],
              [145, -35],
              [145, -30],
              [140, -30],
              [140, -35],
            ],
          ],
        },
      })
    ).toBe(true);
  });
});

describe("isValidPointFeature", () => {
  it("accepts a placed point", () => {
    expect(
      isValidPointFeature({
        type: "Feature",
        geometry: { type: "Point", coordinates: [150, -30] },
      })
    ).toBe(true);
  });

  it("rejects the empty point the tool keeps before a click", () => {
    expect(
      isValidPointFeature({
        type: "Feature",
        geometry: { type: "Point", coordinates: [] },
      })
    ).toBe(false);
    expect(isValidPointFeature(null)).toBe(false);
  });
});

describe("isValidSelectionFeature", () => {
  it("accepts a point or a polygon, not a line", () => {
    expect(
      isValidSelectionFeature({
        geometry: { type: "Point", coordinates: [150, -30] },
      })
    ).toBe(true);
    expect(
      isValidSelectionFeature({
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [0, 0],
              [1, 0],
              [1, 1],
              [0, 1],
              [0, 0],
            ],
          ],
        },
      })
    ).toBe(true);
    expect(
      isValidSelectionFeature({
        geometry: {
          type: "LineString",
          coordinates: [
            [0, 0],
            [1, 1],
          ],
        },
      })
    ).toBe(false);
  });
});
