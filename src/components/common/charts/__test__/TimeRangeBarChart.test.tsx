import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import TimeRangeBarChart, { Bucket, DividedBy } from "../TimeRangeBarChart";
import { OGCCollections } from "@/app/store/OGCCollectionDefinitions";
import dayjs from "@/utils/DayjsUtils";

// Helper to access private functions for testing
// This assumes you add a test-only export at the bottom of TimeRangeBarChart.tsx
const getPrivateFunctions = () => {
  // This will be available if we add a test-only export (see below)
  return (TimeRangeBarChart as any).__testExports;
};

// Mock the @mui/x-charts module
vi.mock("@mui/x-charts", () => ({
  BarChart: ({ series, xAxis, yAxis }: any) => (
    <div data-testid="bar-chart">
      <div data-testid="x-axis">{xAxis[0].label}</div>
      <div data-testid="y-axis">{yAxis[0].label}</div>
      <div data-testid="series">{JSON.stringify(series)}</div>
    </div>
  ),
  axisClasses: {
    left: "left-axis",
    label: "axis-label",
  },
}));

// Sample test data
const mockImosDataIds = ["imos-1", "imos-2"];
const mockTotalDataset: OGCCollections = Object.assign(new OGCCollections(), {
  collections: [
    {
      id: "imos-1",
      extent: {
        temporal: {
          interval: [["2023-01-01T00:00:00Z", "2023-01-02T00:00:00Z"]],
        },
      },
    },
    {
      id: "non-imos",
      extent: {
        temporal: {
          interval: [["2023-01-01T00:00:00Z", "2023-01-03T00:00:00Z"]],
        },
      },
    },
  ],
});
const mockStartDate = dayjs.utc("2023-01-01T00:00:00Z");
const mockEndDate = dayjs.utc("2023-01-03T00:00:00Z");

describe("TimeRangeBarChart", () => {
  beforeEach(() => {
    // Mock window.matchMedia directly in the test file
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true, // Make the property configurable to allow redefinition
      value: vi.fn().mockImplementation((query) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(), // Deprecated
        removeListener: vi.fn(), // Deprecated
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });
  // Clean up window.matchMedia after each test
  afterEach(() => {
    // Reset the mock behavior instead of deleting the property
    vi.clearAllMocks();
  });
  // Test component rendering
  it("renders BarChart with correct props", () => {
    render(
      <TimeRangeBarChart
        imosDataIds={mockImosDataIds}
        totalDataset={mockTotalDataset}
        selectedStartDate={mockStartDate}
        selectedEndDate={mockEndDate}
      />
    );

    expect(screen.getByTestId("bar-chart")).toBeInTheDocument();
    expect(screen.getByTestId("x-axis")).toHaveTextContent("Day");
    expect(screen.getByTestId("y-axis")).toHaveTextContent("Count of Records");

    const series = JSON.parse(screen.getByTestId("series").textContent!);
    expect(series).toHaveLength(2);
    expect(series[0].label).toBe("IMOS Records");
    expect(series[1].label).toBe("All Records");
  });

  // Test determineChartUnit
  it("determineChartUnit returns correct unit based on date range", () => {
    const { determineChartUnit } = getPrivateFunctions();
    const start = dayjs.utc("2023-01-01");
    const end = dayjs.utc("2023-01-10"); // 10 days
    expect(determineChartUnit(start, end)).toBe(DividedBy.day);

    const endMonth = dayjs.utc("2023-12-01"); // ~11 months
    expect(determineChartUnit(start, endMonth)).toBe(DividedBy.month);

    let endYear = dayjs.utc("2031-01-01"); // 8 years
    expect(determineChartUnit(start, endYear)).toBe(DividedBy.month);

    endYear = dayjs.utc("2032-01-01"); // 9 years
    expect(determineChartUnit(start, endYear)).toBe(DividedBy.year);
  });

  // Test calculateDaysBetween
  it("calculateDaysBetween returns correct number of days", () => {
    const { calculateDaysBetween } = getPrivateFunctions();
    const start = dayjs.utc("2023-01-01");
    const end = dayjs.utc("2023-01-03");
    expect(calculateDaysBetween(start, end)).toBe(3); // Inclusive
  });

  // Test calculateMonthBetween
  it("calculateMonthBetween returns correct number of months", () => {
    const { calculateMonthBetween } = getPrivateFunctions();
    const start = dayjs.utc("2023-01-01");
    const end = dayjs.utc("2023-03-01");
    expect(calculateMonthBetween(start, end)).toBe(3); // Inclusive
  });

  // Test calculateYearBetween
  it("calculateYearBetween returns correct number of years", () => {
    const { calculateYearBetween } = getPrivateFunctions();
    const start = dayjs.utc("2023-01-01");
    const end = dayjs.utc("2025-01-01");
    expect(calculateYearBetween(start, end)).toBe(3); // Inclusive
  });

  // Test isIncludedInBucket
  it("isIncludedInBucket correctly determines if interval is in bucket", () => {
    const { isIncludedInBucket, MS_PER_DAY } = getPrivateFunctions();
    const targetStart = dayjs.utc("2023-01-01").valueOf();
    const targetEnd = dayjs.utc("2023-01-02").valueOf();
    const bucketStart = dayjs.utc("2023-01-01").valueOf();
    const bucketEnd = dayjs.utc("2023-01-01T23:59:59").valueOf();

    expect(
      isIncludedInBucket(targetStart, targetEnd, bucketStart, bucketEnd)
    ).toBe(true);
    expect(
      isIncludedInBucket(
        targetStart,
        targetEnd,
        targetEnd + 1,
        bucketEnd + MS_PER_DAY
      )
    ).toBe(false);
  });

  // Test determineXWithBucketsBy
  it("determineXWithBucketsBy generates correct buckets and xValues", () => {
    const { determineXWithBucketsBy } = getPrivateFunctions();
    const { xValues, buckets } = determineXWithBucketsBy(
      mockStartDate,
      mockEndDate,
      mockImosDataIds,
      mockTotalDataset,
      "Day"
    );

    expect(xValues).toHaveLength(3);
    expect(buckets).toHaveLength(3);
    expect(buckets[0].imosOnlyCount).toBe(1); // imos-1 overlaps
    expect(buckets[0].total).toBe(2); // Both collections overlap
  });

  it("counts historical intervals overlapping the visible range from 1970", () => {
    const { determineXWithBucketsBy } = getPrivateFunctions();
    const totalDataset = Object.assign(new OGCCollections(), {
      collections: [
        {
          id: "historical",
          extent: {
            temporal: {
              interval: [["1840-01-01T00:00:00Z", "2000-01-01T00:00:00Z"]],
            },
          },
        },
      ],
    });
    const { xValues, buckets } = determineXWithBucketsBy(
      dayjs.utc("1970-01-01"),
      dayjs.utc("1972-12-31"),
      ["historical"],
      totalDataset,
      DividedBy.year
    );

    expect(xValues[0].getUTCFullYear()).toBe(1970);
    expect(buckets).toHaveLength(3);
    expect(
      buckets.every(
        (bucket: Bucket) => bucket.total === 1 && bucket.imosOnlyCount === 1
      )
    ).toBe(true);
  });

  it("counts a collection once when open-ended and closed intervals both overlap", () => {
    const { determineXWithBucketsBy } = getPrivateFunctions();
    const totalDataset = Object.assign(new OGCCollections(), {
      collections: [
        {
          id: "mixed-open-closed",
          extent: {
            temporal: {
              interval: [
                ["1964-10-14T14:00:00.000Z", null],
                ["1964-10-14T14:00:00.000Z", "1964-10-22T13:59:59.000Z"],
              ],
            },
          },
        },
      ],
    });
    const { buckets } = determineXWithBucketsBy(
      dayjs.utc("1964-10-14"),
      dayjs.utc("1964-10-16"),
      [],
      totalDataset,
      DividedBy.day
    );

    expect(buckets).toHaveLength(3);
    expect(buckets.every((bucket: Bucket) => bucket.total === 1)).toBe(true);
  });

  it("does not extend mixed open+closed records past the closed end", () => {
    const { determineXWithBucketsBy } = getPrivateFunctions();
    const totalDataset = Object.assign(new OGCCollections(), {
      collections: [
        {
          id: "mixed-open-closed",
          extent: {
            temporal: {
              interval: [
                ["1964-10-14T14:00:00.000Z", null],
                ["1964-10-14T14:00:00.000Z", "1964-10-22T13:59:59.000Z"],
              ],
            },
          },
        },
      ],
    });
    const { buckets } = determineXWithBucketsBy(
      dayjs.utc("2026-04-01"),
      dayjs.utc("2026-04-01"),
      [],
      totalDataset,
      DividedBy.day
    );

    expect(buckets).toHaveLength(1);
    expect(buckets[0].total).toBe(0);
  });

  it("keeps truly open-ended collections ongoing and dedupes identical null ends", () => {
    const { determineXWithBucketsBy } = getPrivateFunctions();
    const totalDataset = Object.assign(new OGCCollections(), {
      collections: [
        {
          id: "open-ended",
          extent: {
            temporal: {
              interval: [
                ["2010-12-31T13:00:00.000Z", null],
                ["2010-12-31T13:00:00.000Z", null],
              ],
            },
          },
        },
      ],
    });
    const { buckets } = determineXWithBucketsBy(
      dayjs.utc("2026-04-01"),
      dayjs.utc("2026-04-01"),
      ["open-ended"],
      totalDataset,
      DividedBy.day
    );

    expect(buckets).toHaveLength(1);
    expect(buckets[0].total).toBe(1);
    expect(buckets[0].imosOnlyCount).toBe(1);
  });

  it("keeps an open-ended range when its start differs from closed siblings", () => {
    const { determineXWithBucketsBy } = getPrivateFunctions();
    const totalDataset = Object.assign(new OGCCollections(), {
      collections: [
        {
          id: "unrelated-closed-and-open",
          extent: {
            temporal: {
              interval: [
                ["2010-01-01T00:00:00.000Z", null],
                ["1960-01-01T00:00:00.000Z", "1965-01-01T00:00:00.000Z"],
              ],
            },
          },
        },
      ],
    });
    const { buckets } = determineXWithBucketsBy(
      dayjs.utc("2026-04-01"),
      dayjs.utc("2026-04-01"),
      [],
      totalDataset,
      DividedBy.day
    );

    expect(buckets).toHaveLength(1);
    expect(buckets[0].total).toBe(1);
  });

  it("keeps an open-ended range whose start is only inside a closed range", () => {
    const { determineXWithBucketsBy } = getPrivateFunctions();
    const totalDataset = Object.assign(new OGCCollections(), {
      collections: [
        {
          id: "overlap-distinct-starts",
          extent: {
            temporal: {
              interval: [
                ["2000-01-01T00:00:00.000Z", "2015-01-01T00:00:00.000Z"],
                ["2010-01-01T00:00:00.000Z", null],
              ],
            },
          },
        },
      ],
    });
    const { buckets } = determineXWithBucketsBy(
      dayjs.utc("2026-04-01"),
      dayjs.utc("2026-04-01"),
      [],
      totalDataset,
      DividedBy.day
    );

    expect(buckets).toHaveLength(1);
    expect(buckets[0].total).toBe(1);
  });

  it("skips intervals with malformed start or end dates", () => {
    const { determineXWithBucketsBy } = getPrivateFunctions();
    const totalDataset = Object.assign(new OGCCollections(), {
      collections: [
        {
          id: "bad-start",
          extent: {
            temporal: {
              interval: [["not-a-date", "2026-04-02T00:00:00.000Z"]],
            },
          },
        },
        {
          id: "bad-end",
          extent: {
            temporal: {
              interval: [["2026-04-01T00:00:00.000Z", "also-not-a-date"]],
            },
          },
        },
        {
          id: "good",
          extent: {
            temporal: {
              interval: [
                ["2026-04-01T00:00:00.000Z", "2026-04-02T00:00:00.000Z"],
              ],
            },
          },
        },
      ],
    });
    const { buckets } = determineXWithBucketsBy(
      dayjs.utc("2026-04-01"),
      dayjs.utc("2026-04-01"),
      [],
      totalDataset,
      DividedBy.day
    );

    expect(buckets).toHaveLength(1);
    expect(buckets[0].total).toBe(1);
  });

  // Test createSeries
  it("createSeries generates correct series data", () => {
    const { createSeries } = getPrivateFunctions();
    const buckets: Bucket[] = [
      { start: 0, end: 1, imosOnlyCount: 1, total: 2 },
      { start: 1, end: 2, imosOnlyCount: 0, total: 1 },
    ];
    const series = createSeries(buckets);

    expect(series).toHaveLength(2);
    expect(series[0].data).toEqual([1, 0]);
    expect(series[1].data).toEqual([1, 1]);
  });
});
