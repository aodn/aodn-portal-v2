import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import DateSliderRange, { DateSliderPoint } from "../DateSlider";
import dayjs from "@/utils/DayjsUtils";
import { dateDefault } from "../../constants";
import { dayjsToUnixMs, toAppDayjs } from "@/utils/DateUtils";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("DateSliderRange keyboard", () => {
  it("moves the focused thumb by one day on ArrowLeft/ArrowRight", async () => {
    const user = userEvent.setup();
    const onDateRangeChange = vi.fn();
    const minDate = "2020-01-01";
    const maxDate = "2020-01-31";

    render(
      <DateSliderRange
        currentMinDate={minDate}
        currentMaxDate={maxDate}
        minDate={minDate}
        maxDate={maxDate}
        onDateRangeChange={onDateRangeChange}
      />
    );

    const inputs = screen.getAllByRole("slider");
    // Two thumbs: start and end. Focus the start thumb.
    const startThumb = inputs[0];
    startThumb.focus();
    expect(startThumb).toHaveFocus();

    const startBefore = Number(startThumb.getAttribute("aria-valuenow"));

    await user.keyboard("{ArrowRight}");

    const startAfterRight = Number(startThumb.getAttribute("aria-valuenow"));
    expect(startAfterRight - startBefore).toBe(DAY_MS);
    // The thumb moves at once; the commit lands after the 0.5s debounce.
    await waitFor(() => expect(onDateRangeChange).toHaveBeenCalled());

    await user.keyboard("{ArrowLeft}");

    const startAfterLeft = Number(startThumb.getAttribute("aria-valuenow"));
    expect(startAfterLeft).toBe(startBefore);
  });
});

describe("DateSliderRange min floor", () => {
  it("defaults the min thumb to 1 Jan 1830 when dataset min is earlier", () => {
    const onDateRangeChange = vi.fn();
    const floorValue = dayjsToUnixMs(dateDefault.min);

    render(
      <DateSliderRange
        currentMinDate={undefined}
        currentMaxDate={undefined}
        minDate="1820-06-15"
        maxDate="2020-01-31"
        onDateRangeChange={onDateRangeChange}
      />
    );

    const inputs = screen.getAllByRole("slider");
    const startThumb = inputs[0];
    expect(Number(startThumb.getAttribute("aria-valuenow"))).toBe(floorValue);
    expect(Number(startThumb.getAttribute("aria-valuemin"))).toBe(floorValue);
    // Bottom rail label shows the floored min (value labels may also render it)
    expect(screen.getAllByText("01 Jan 1830").length).toBeGreaterThan(0);
  });

  it("keeps the dataset min when it is on or after 1 Jan 1830", () => {
    const onDateRangeChange = vi.fn();
    const minDate = "1980-03-01";
    const expected = dayjsToUnixMs(
      toAppDayjs(minDate, dateDefault.DATE_FORMAT)
    );

    render(
      <DateSliderRange
        currentMinDate={undefined}
        currentMaxDate={undefined}
        minDate={minDate}
        maxDate="2020-01-31"
        onDateRangeChange={onDateRangeChange}
      />
    );

    const startThumb = screen.getAllByRole("slider")[0];
    expect(Number(startThumb.getAttribute("aria-valuenow"))).toBe(expected);
    expect(Number(startThumb.getAttribute("aria-valuemin"))).toBe(expected);
  });

  it("places thumbs at rail ends on init (start-of-day min, end-of-day max)", () => {
    const onDateRangeChange = vi.fn();
    const minDate = "2020-01-01";
    const maxDate = "2020-01-31";
    const minValue = dayjsToUnixMs(
      toAppDayjs(minDate, dateDefault.DATE_FORMAT)
    );
    const maxValue = dayjsToUnixMs(
      toAppDayjs(maxDate, dateDefault.DATE_FORMAT),
      true
    );

    render(
      <DateSliderRange
        currentMinDate={undefined}
        currentMaxDate={undefined}
        minDate={minDate}
        maxDate={maxDate}
        onDateRangeChange={onDateRangeChange}
      />
    );

    const inputs = screen.getAllByRole("slider");
    expect(Number(inputs[0].getAttribute("aria-valuenow"))).toBe(minValue);
    expect(Number(inputs[1].getAttribute("aria-valuenow"))).toBe(maxValue);
    expect(Number(inputs[0].getAttribute("aria-valuemin"))).toBe(minValue);
    expect(Number(inputs[0].getAttribute("aria-valuemax"))).toBe(maxValue);
    // Distinct ends — not both stuck on the left
    expect(Number(inputs[0].getAttribute("aria-valuenow"))).toBeLessThan(
      Number(inputs[1].getAttribute("aria-valuenow"))
    );
  });

  it("places thumbs at both ends when min and max are the same calendar day", () => {
    // Regression: end thumb used start-of-day while rail max used end-of-day,
    // so both values equaled min and MUI stacked both dots on the left.
    const onDateRangeChange = vi.fn();
    const day = "1970-01-21";
    const minValue = dayjsToUnixMs(toAppDayjs(day, dateDefault.DATE_FORMAT));
    const maxValue = dayjsToUnixMs(
      toAppDayjs(day, dateDefault.DATE_FORMAT),
      true
    );

    render(
      <DateSliderRange
        currentMinDate={undefined}
        currentMaxDate={undefined}
        minDate={day}
        maxDate={day}
        onDateRangeChange={onDateRangeChange}
      />
    );

    const inputs = screen.getAllByRole("slider");
    expect(Number(inputs[0].getAttribute("aria-valuenow"))).toBe(minValue);
    expect(Number(inputs[1].getAttribute("aria-valuenow"))).toBe(maxValue);
    expect(Number(inputs[0].getAttribute("aria-valuemin"))).toBe(minValue);
    expect(Number(inputs[0].getAttribute("aria-valuemax"))).toBe(maxValue);
    expect(maxValue).toBeGreaterThan(minValue);
  });

  it("keeps a pre-1970 end date on the same day when re-applied", () => {
    // Regression: endOf("day") drifted a 1969 end date into another day, so
    // the next commit sent a shifted "To" date to the download conditions.
    const endDate = "1969-02-27";

    render(
      <DateSliderRange
        currentMinDate="1960-01-01"
        currentMaxDate={endDate}
        minDate="1960-01-01"
        maxDate="2020-01-31"
        onDateRangeChange={vi.fn()}
      />
    );

    const endThumb = screen.getAllByRole("slider")[1];
    const value = Number(endThumb.getAttribute("aria-valuenow"));
    expect(new Date(value).toISOString()).toBe(`${endDate}T23:59:59.999Z`);
  });
});

describe("DateSliderPoint rail ends", () => {
  const points = [
    dayjs.tz("2020-01-10").valueOf(),
    dayjs.tz("2020-01-20").valueOf(),
  ];
  const railOf = () => {
    const thumb = screen.getByRole("slider");
    return [
      Number(thumb.getAttribute("aria-valuemin")),
      Number(thumb.getAttribute("aria-valuemax")),
    ];
  };

  it("uses min/max as the rail ends when they are wider than the points", () => {
    const min = dayjs.tz("2020-01-01").valueOf();
    const max = dayjs.tz("2020-01-31").valueOf();
    render(<DateSliderPoint valid_points={points} min={min} max={max} />);
    expect(railOf()).toEqual([min, max]);
    // Selection still defaults to the last real point.
    expect(
      Number(screen.getByRole("slider").getAttribute("aria-valuenow"))
    ).toBe(points[1]);
  });

  it("never narrows the rail below the first and last point", () => {
    render(
      <DateSliderPoint
        valid_points={points}
        min={dayjs.tz("2020-01-15").valueOf()}
        max={dayjs.tz("2020-01-16").valueOf()}
      />
    );
    expect(railOf()).toEqual(points);
  });

  it("falls back to the points without min/max", () => {
    render(<DateSliderPoint valid_points={points} />);
    expect(railOf()).toEqual(points);
  });
});

describe("DateSliderPoint keyboard", () => {
  it("steps between discrete marks with ArrowLeft/ArrowRight", async () => {
    const user = userEvent.setup();
    const onDatePointChange = vi.fn();
    const points = [
      dayjs.tz("2020-01-01").valueOf(),
      dayjs.tz("2020-01-15").valueOf(),
      dayjs.tz("2020-02-01").valueOf(),
    ];

    render(
      <DateSliderPoint
        valid_points={[...points]}
        onDatePointChange={onDatePointChange}
      />
    );

    const thumb = screen.getByRole("slider");
    thumb.focus();
    expect(thumb).toHaveFocus();

    // Default selection is the last mark
    expect(Number(thumb.getAttribute("aria-valuenow"))).toBe(points[2]);

    await user.keyboard("{ArrowLeft}");
    expect(Number(thumb.getAttribute("aria-valuenow"))).toBe(points[1]);
    // The thumb moves at once; the commit lands after the 0.5s debounce.
    await waitFor(() =>
      expect(onDatePointChange).toHaveBeenLastCalledWith(
        expect.anything(),
        points[1]
      )
    );

    await user.keyboard("{ArrowLeft}");
    expect(Number(thumb.getAttribute("aria-valuenow"))).toBe(points[0]);

    // At the first mark, ArrowLeft should not move further
    await user.keyboard("{ArrowLeft}");
    expect(Number(thumb.getAttribute("aria-valuenow"))).toBe(points[0]);

    await user.keyboard("{ArrowRight}");
    expect(Number(thumb.getAttribute("aria-valuenow"))).toBe(points[1]);
  });
});

/** Longer than the slider's 0.5s commit debounce. */
const PAST_DEBOUNCE_MS = 600;

describe("DateSliderPoint empty marks", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  // Reachable on the tile path (marks arrive async) and on the WMS path, where
  // discreteTimeSliderValues.get() misses whenever the selected layer name
  // differs from the stored key. Both used to throw on sorted_marks[0].value.
  it.each([[[]], [undefined]])(
    "renders nothing for %j without throwing",
    async (points) => {
      const onDatePointChange = vi.fn();

      expect(() =>
        render(
          <DateSliderPoint
            valid_points={points}
            onDatePointChange={onDatePointChange}
          />
        )
      ).not.toThrow();

      expect(screen.queryByRole("slider")).not.toBeInTheDocument();

      await act(async () => {
        vi.advanceTimersByTime(PAST_DEBOUNCE_MS);
      });
      expect(onDatePointChange).not.toHaveBeenCalled();
    }
  );
});

describe("DateSliderPoint resync", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("snaps to the new last mark when marks change, without notifying", async () => {
    const onDatePointChange = vi.fn();
    const first = [
      dayjs.tz("2020-01-01").valueOf(),
      dayjs.tz("2020-01-15").valueOf(),
    ];
    const second = [
      dayjs.tz("2021-06-01").valueOf(),
      dayjs.tz("2021-06-02").valueOf(),
    ];

    const { rerender } = render(
      <DateSliderPoint
        valid_points={[...first]}
        onDatePointChange={onDatePointChange}
      />
    );
    expect(
      Number(screen.getByRole("slider").getAttribute("aria-valuenow"))
    ).toBe(first[1]);

    rerender(
      <DateSliderPoint
        valid_points={[...second]}
        onDatePointChange={onDatePointChange}
      />
    );

    expect(
      Number(screen.getByRole("slider").getAttribute("aria-valuenow"))
    ).toBe(second[1]);

    await act(async () => {
      vi.advanceTimersByTime(PAST_DEBOUNCE_MS);
    });
    // The parent derives the same default from the same source; notifying here
    // would be a render loop.
    expect(onDatePointChange).not.toHaveBeenCalled();
  });
});

describe("DateSliderPoint display", () => {
  const points = [Date.UTC(2024, 0, 1), Date.UTC(2024, 0, 2)];

  it("shows the selected date formatted as DD MMM YYYY", () => {
    render(<DateSliderPoint valid_points={[...points]} />);

    expect(
      screen.getByText("Displaying 02 Jan 2024", { selector: "p" })
    ).toBeInTheDocument();
  });

  it("applies sx overrides on the container", () => {
    render(
      <DateSliderPoint
        valid_points={[...points]}
        sx={{ mx: 0, borderRadius: 0, backgroundColor: "#fff" }}
      />
    );

    const container = screen.getByTestId("dateslider-daterange-menu-button");
    expect(container).toHaveStyle({
      marginLeft: "0px",
      marginRight: "0px",
      borderRadius: "0px",
      backgroundColor: "#fff",
    });
  });
});

describe("DateSliderPoint marks", () => {
  it("keeps mark nodes out of the DOM", () => {
    // MUI renders one span per mark on every render, which made dragging slow
    // on layers with thousands of times. The rail gradient shows them instead.
    const start = dayjs.tz("2020-01-01").valueOf();
    const points = Array.from({ length: 500 }, (_, i) => start + i * DAY_MS);

    const { container } = render(<DateSliderPoint valid_points={points} />);

    expect(container.querySelectorAll(".MuiSlider-mark")).toHaveLength(0);
    // The thumb still starts on the newest mark.
    expect(
      Number(screen.getByRole("slider").getAttribute("aria-valuenow"))
    ).toBe(points[points.length - 1]);
  });
});

describe("DateSliderPoint arrow key notifications", () => {
  const points = [
    dayjs.tz("2020-01-01").valueOf(),
    dayjs.tz("2020-01-15").valueOf(),
    dayjs.tz("2020-02-01").valueOf(),
  ];

  it("notifies once per arrow key press", () => {
    const user = userEvent.setup();
    const onDatePointChange = vi.fn();

    render(
      <DateSliderPoint
        valid_points={[...points]}
        onDatePointChange={onDatePointChange}
      />
    );

    const thumb = screen.getByRole("slider");
    thumb.focus();

    user.keyboard("{ArrowLeft}");

    return waitFor(() => {
      expect(onDatePointChange).toHaveBeenCalledTimes(1);
    }).then(() => {
      // MUI's own key handler used to fire a second, stale notification.
      expect(onDatePointChange).toHaveBeenCalledWith(
        expect.anything(),
        points[1]
      );
      expect(Number(thumb.getAttribute("aria-valuenow"))).toBe(points[1]);
    });
  });

  it("stays on the last mark when pressing ArrowRight at the end", () => {
    const user = userEvent.setup();
    const onDatePointChange = vi.fn();

    render(
      <DateSliderPoint
        valid_points={[...points]}
        onDatePointChange={onDatePointChange}
      />
    );

    const thumb = screen.getByRole("slider");
    thumb.focus();

    // ArrowRight does nothing at the end, so only ArrowLeft should notify.
    user.keyboard("{ArrowRight}{ArrowLeft}");

    // The thumb moves at once; the commit lands after the 0.5s debounce.
    return waitFor(() => {
      expect(onDatePointChange).toHaveBeenCalledTimes(1);
    }).then(() => {
      expect(Number(thumb.getAttribute("aria-valuenow"))).toBe(points[1]);
      expect(onDatePointChange).toHaveBeenCalledWith(
        expect.anything(),
        points[1]
      );
    });
  });
});

describe("slider commit debounce", () => {
  it("collapses a burst of point steps into one commit on the last mark", () => {
    const user = userEvent.setup();
    const onDatePointChange = vi.fn();
    const points = [
      dayjs.tz("2020-01-01").valueOf(),
      dayjs.tz("2020-01-15").valueOf(),
      dayjs.tz("2020-02-01").valueOf(),
    ];

    render(
      <DateSliderPoint
        valid_points={[...points]}
        onDatePointChange={onDatePointChange}
      />
    );

    const thumb = screen.getByRole("slider");
    thumb.focus();

    // Starts on the newest mark; two quick steps back land on the first one.
    user.keyboard("{ArrowLeft}{ArrowLeft}");

    return waitFor(() => {
      expect(onDatePointChange).toHaveBeenLastCalledWith(
        expect.anything(),
        points[0]
      );
    }).then(() => {
      // Only the final mark is sent: no call per step, and none up front.
      expect(onDatePointChange).toHaveBeenCalledTimes(1);
      expect(Number(thumb.getAttribute("aria-valuenow"))).toBe(points[0]);
    });
  });

  it("collapses a burst of range steps into one commit on the final range", () => {
    const user = userEvent.setup();
    const onDateRangeChange = vi.fn();
    const minDate = "2020-01-01";
    const maxDate = "2020-01-31";

    render(
      <DateSliderRange
        currentMinDate={minDate}
        currentMaxDate={maxDate}
        minDate={minDate}
        maxDate={maxDate}
        onDateRangeChange={onDateRangeChange}
      />
    );

    const [startThumb, endThumb] = screen.getAllByRole("slider");
    const startBefore = Number(startThumb.getAttribute("aria-valuenow"));
    const end = Number(endThumb.getAttribute("aria-valuenow"));
    startThumb.focus();

    user.keyboard("{ArrowRight}{ArrowRight}{ArrowRight}");

    const expectedStart = startBefore + 3 * DAY_MS;

    return waitFor(() => {
      expect(onDateRangeChange).toHaveBeenLastCalledWith(expect.anything(), [
        expectedStart,
        end,
      ]);
    }).then(() => {
      expect(onDateRangeChange).toHaveBeenCalledTimes(1);
      expect(Number(startThumb.getAttribute("aria-valuenow"))).toBe(
        expectedStart
      );
    });
  });
});
