import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import type { Map as Mapbox } from "mapbox-gl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MapboxDraw from "@mapbox/mapbox-gl-draw";
import SpatialSelectionTool, {
  DRAW_POINT_MODE,
  DRAW_POLYGON_MODE,
  DRAW_RECTANGLE_MODE,
} from "@/components/map/mapbox/controls/menu/SpatialSelectionTool";
import drawStyles from "@/components/map/mapbox/controls/menu/drawStyles";

const mocks = vi.hoisted(() => ({
  currentMode: "simple_select",
  setLngLat: vi.fn(),
  draw: {
    add: vi.fn(),
    get: vi.fn(),
    changeMode: vi.fn(),
    delete: vi.fn(),
    deleteAll: vi.fn(),
    getAll: vi.fn((): { features: unknown[] } => ({ features: [] })),
    getMode: vi.fn(),
    getSelectedIds: vi.fn((): string[] => []),
    setFeatureProperty: vi.fn(),
  },
}));

vi.mock("@mapbox/mapbox-gl-draw", () => {
  const MapboxDraw = Object.assign(
    vi.fn(function () {
      return mocks.draw;
    }),
    { modes: {} }
  );
  return { default: MapboxDraw };
});

vi.mock("mapbox-gl", async (importOriginal) => {
  const original = await importOriginal<typeof import("mapbox-gl")>();
  return {
    ...original,
    Marker: class {
      element: HTMLElement;
      constructor({ element }: { element: HTMLElement }) {
        this.element = element;
      }
      setLngLat(position: [number, number]) {
        mocks.setLngLat(position);
        return this;
      }
      addTo(map: Mapbox) {
        map.getContainer().appendChild(this.element);
        return this;
      }
      remove() {
        this.element.remove();
      }
    },
  };
});

const createMockMap = () => {
  const container = document.createElement("div");
  container.id = "draw-rect-test-map";
  document.body.appendChild(container);

  return {
    addControl: vi.fn(),
    dragPan: {
      disable: vi.fn(),
      enable: vi.fn(),
    },
    getContainer: vi.fn(() => container),
    off: vi.fn(),
    on: vi.fn(),
    removeControl: vi.fn(),
  } as unknown as Mapbox;
};

describe("SpatialSelectionTool toggles", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.currentMode = "simple_select";
    mocks.draw.getMode.mockImplementation(() => mocks.currentMode);
    mocks.draw.changeMode.mockImplementation((mode: string) => {
      mocks.currentMode = mode;
    });
  });

  it("disables bounding box drawing when the active tool is clicked again", () => {
    render(<SpatialSelectionTool map={createMockMap()} />);
    const button = screen.getByRole("button", { name: "draw-rect-menu" });

    fireEvent.click(button);
    expect(mocks.draw.changeMode).toHaveBeenLastCalledWith(DRAW_RECTANGLE_MODE);

    fireEvent.click(button);
    expect(mocks.draw.changeMode).toHaveBeenLastCalledWith("simple_select");
  });

  it("leaves interaction restoration to BBOX mode on completion", () => {
    const map = createMockMap();
    render(<SpatialSelectionTool map={map} />);
    fireEvent.click(screen.getByRole("button", { name: "draw-rect-menu" }));
    // API changeMode is silent: only internal completion fires modechange.
    const listener = vi
      .mocked(map.on)
      .mock.calls.find(
        ([event]) => event === "draw.modechange"
      )?.[1] as unknown as (event: { mode: string }) => void;
    act(() => listener({ mode: "simple_select" }));
    expect(map.dragPan.enable).not.toHaveBeenCalled();
    expect(map.dragPan.disable).not.toHaveBeenCalled();
  });

  it("disables polygon drawing when the active tool is clicked again", () => {
    render(<SpatialSelectionTool map={createMockMap()} />);
    const button = screen.getByRole("button", {
      name: "polygon-selection-menu",
    });

    fireEvent.click(button);
    expect(mocks.draw.changeMode).toHaveBeenLastCalledWith(DRAW_POLYGON_MODE);

    fireEvent.click(button);
    expect(mocks.draw.changeMode).toHaveBeenLastCalledWith("simple_select");
  });
});

describe("SpatialSelectionTool keyboard delete", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.currentMode = "simple_select";
    mocks.draw.getMode.mockImplementation(() => mocks.currentMode);
    mocks.draw.changeMode.mockImplementation((mode: string) => {
      mocks.currentMode = mode;
    });
    mocks.draw.getSelectedIds.mockReturnValue([]);
  });

  afterEach(() => {
    vi.useRealTimers();
    mocks.draw.getAll.mockReturnValue({ features: [] });
  });

  it("Delete key deletes all features when none are selected", () => {
    vi.useFakeTimers();
    mocks.draw.getAll.mockReturnValue({
      features: [
        {
          id: "feature-1",
          type: "Feature",
          geometry: {
            type: "Polygon",
            coordinates: [
              [
                [0, 0],
                [1, 0],
                [1, 1],
                [0, 1],
              ],
            ],
          },
          properties: {},
        },
      ],
    });

    const map = createMockMap();
    render(<SpatialSelectionTool map={map} />);

    // Let the 100ms mode-polling interval flip hasFeatures to true
    act(() => {
      vi.advanceTimersByTime(100);
    });

    // The mount-time reconcile effect also calls deleteAll() once (features
    // defaults to []); clear that unrelated call before exercising the key.
    mocks.draw.deleteAll.mockClear();
    mocks.draw.delete.mockClear();

    fireEvent.keyDown(map.getContainer(), { key: "Delete" });

    expect(mocks.draw.deleteAll).toHaveBeenCalledTimes(1);
    expect(mocks.draw.delete).not.toHaveBeenCalled();
  });

  it("Backspace key deletes only the selected features", () => {
    vi.useFakeTimers();
    mocks.draw.getAll.mockReturnValue({
      features: [
        {
          id: "feature-1",
          type: "Feature",
          geometry: {
            type: "Polygon",
            coordinates: [
              [
                [0, 0],
                [1, 0],
                [1, 1],
                [0, 1],
              ],
            ],
          },
          properties: {},
        },
      ],
    });
    mocks.draw.getSelectedIds.mockReturnValue(["feature-1"]);

    const map = createMockMap();
    render(<SpatialSelectionTool map={map} />);

    act(() => {
      vi.advanceTimersByTime(100);
    });

    mocks.draw.deleteAll.mockClear();
    mocks.draw.delete.mockClear();

    fireEvent.keyDown(map.getContainer(), { key: "Backspace" });

    expect(mocks.draw.delete).toHaveBeenCalledWith(["feature-1"]);
    expect(mocks.draw.deleteAll).not.toHaveBeenCalled();
  });

  it("ignores Backspace when focus is outside the map", () => {
    vi.useFakeTimers();
    mocks.draw.getAll.mockReturnValue({
      features: [
        {
          id: "feature-1",
          type: "Feature",
          geometry: {
            type: "Polygon",
            coordinates: [
              [
                [0, 0],
                [1, 0],
                [1, 1],
                [0, 1],
              ],
            ],
          },
          properties: {},
        },
      ],
    });
    mocks.draw.getSelectedIds.mockReturnValue(["feature-1"]);

    render(<SpatialSelectionTool map={createMockMap()} />);

    act(() => {
      vi.advanceTimersByTime(100);
    });

    mocks.draw.deleteAll.mockClear();
    mocks.draw.delete.mockClear();

    // e.g. focus left on the Download button after clicking it
    const outsideButton = document.createElement("button");
    document.body.appendChild(outsideButton);
    fireEvent.keyDown(outsideButton, { key: "Backspace" });
    fireEvent.keyDown(document, { key: "Delete" });

    expect(mocks.draw.delete).not.toHaveBeenCalled();
    expect(mocks.draw.deleteAll).not.toHaveBeenCalled();
    outsideButton.remove();
  });

  it("ignores Delete when no features exist", () => {
    vi.useFakeTimers();
    const map = createMockMap();
    render(<SpatialSelectionTool map={map} />);

    act(() => {
      vi.advanceTimersByTime(100);
    });

    mocks.draw.deleteAll.mockClear();
    mocks.draw.delete.mockClear();

    fireEvent.keyDown(map.getContainer(), { key: "Delete" });

    expect(mocks.draw.deleteAll).not.toHaveBeenCalled();
    expect(mocks.draw.delete).not.toHaveBeenCalled();
  });
});

describe("selection labels and individual removal", () => {
  afterEach(() => {
    mocks.draw.getAll.mockReturnValue({ features: [] });
  });

  it("numbers only boxes and renumbers them after individual deletion", () => {
    const features = ["box", "polygon", "box-2"].map((id) => ({
      id,
      type: "Feature",
      properties: { selectionType: id === "polygon" ? "polygon" : "bbox" },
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
    }));
    mocks.draw.getAll.mockReturnValue({ features });
    mocks.draw.delete.mockImplementation((id: string) => {
      mocks.draw.getAll.mockReturnValue({
        features: features.filter((feature) => feature.id !== id),
      });
    });
    const onChangeFeatures = vi.fn();
    const map = createMockMap();
    const mapClick = vi.fn();
    map.getContainer().addEventListener("click", mapClick);
    const { unmount } = render(
      <SpatialSelectionTool map={map} onChangeFeatures={onChangeFeatures} />
    );
    expect(
      screen.getByRole("button", { name: "Remove selection 2" })
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: /Remove selection/ })
    ).toHaveLength(2);
    mocks.draw.delete.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Remove selection 1" }));
    expect(mocks.draw.delete).toHaveBeenCalledExactlyOnceWith("box");
    expect(
      screen.queryByRole("button", { name: "Remove selection 2" })
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText("Selection 1")).toBeInTheDocument();
    expect(screen.queryByLabelText("Selection 2")).not.toBeInTheDocument();
    expect(onChangeFeatures).toHaveBeenLastCalledWith(
      features.slice(1),
      expect.any(Function)
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove selection 1" }));
    expect(mocks.draw.delete).toHaveBeenLastCalledWith("box-2");
    expect(mapClick).not.toHaveBeenCalled();
    unmount();
    expect(map.getContainer().children).toHaveLength(0);
  });
});

describe("selection colours", () => {
  afterEach(() => {
    mocks.draw.getAll.mockReturnValue({ features: [] });
  });

  it("draws bbox and polygon selections with the draw styles", () => {
    render(<SpatialSelectionTool map={createMockMap()} />);

    expect(MapboxDraw).toHaveBeenLastCalledWith(
      expect.objectContaining({ styles: drawStyles })
    );
  });

  it("shows the selection number on the badge colour", () => {
    mocks.draw.getAll.mockReturnValue({
      features: [
        {
          id: "box",
          type: "Feature",
          properties: { selectionType: "bbox" },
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
        },
      ],
    });
    render(<SpatialSelectionTool map={createMockMap()} />);

    // DRAW_SELECTION_SYMBOLOGY.BADGE_COLOR is palette.primary1 #3B6E8F
    expect(screen.getByLabelText("Selection 1").parentElement).toHaveStyle({
      backgroundColor: "rgb(59, 110, 143)",
    });
  });
});

it("moves the box marker during dragging before draw.update and cleans up the listener", () => {
  const feature = {
    id: "drag-box",
    type: "Feature",
    properties: { selectionType: "bbox" },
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
  };
  mocks.draw.getAll.mockReturnValue({ features: [feature] });
  const map = createMockMap();
  const onChangeFeatures = vi.fn();
  const { unmount } = render(
    <SpatialSelectionTool map={map} onChangeFeatures={onChangeFeatures} />
  );
  const renderListener = vi
    .mocked(map.on)
    .mock.calls.find(
      ([event]) => event === "draw.render"
    )?.[1] as unknown as () => void;
  expect(renderListener).toBeTypeOf("function");
  onChangeFeatures.mockClear();
  mocks.setLngLat.mockClear();
  mocks.draw.get.mockReturnValue({
    ...feature,
    geometry: {
      type: "Polygon",
      coordinates: [
        [
          [2, 3],
          [3, 3],
          [3, 4],
          [2, 4],
          [2, 3],
        ],
      ],
    },
  });
  act(() => renderListener());
  expect(mocks.draw.get).toHaveBeenCalledWith("drag-box");
  expect(mocks.setLngLat).toHaveBeenLastCalledWith([3, 4]);
  expect(onChangeFeatures).not.toHaveBeenCalled();
  unmount();
  expect(map.off).toHaveBeenCalledWith("draw.render", renderListener);
  mocks.draw.getAll.mockReturnValue({ features: [] });
});

describe("point selection tool", () => {
  const POINT_BUTTON = "draw-point-menu-button";
  const square = {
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
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.currentMode = "simple_select";
    mocks.draw.getMode.mockImplementation(() => mocks.currentMode);
    mocks.draw.changeMode.mockImplementation((mode: string) => {
      mocks.currentMode = mode;
    });
  });

  afterEach(() => {
    mocks.draw.getAll.mockReturnValue({ features: [] });
  });

  it("is hidden unless showPointTool is set", () => {
    const { unmount } = render(<SpatialSelectionTool map={createMockMap()} />);
    expect(screen.queryByTestId(POINT_BUTTON)).not.toBeInTheDocument();
    unmount();

    render(<SpatialSelectionTool map={createMockMap()} showPointTool />);
    expect(screen.getByTestId(POINT_BUTTON)).toBeInTheDocument();
  });

  it("turns point mode on, then off when clicked again", () => {
    const user = userEvent.setup();
    render(<SpatialSelectionTool map={createMockMap()} showPointTool />);

    user.click(screen.getByTestId(POINT_BUTTON));

    return waitFor(() => {
      expect(mocks.draw.changeMode).toHaveBeenLastCalledWith(DRAW_POINT_MODE);
    }).then(() => {
      user.click(screen.getByTestId(POINT_BUTTON));
      return waitFor(() => {
        expect(mocks.draw.changeMode).toHaveBeenLastCalledWith("simple_select");
      });
    });
  });

  it("keeps map panning on in point mode", () => {
    const map = createMockMap();
    render(<SpatialSelectionTool map={map} showPointTool />);
    const listener = vi
      .mocked(map.on)
      .mock.calls.find(
        ([event]) => event === "draw.modechange"
      )?.[1] as unknown as (event: { mode: string }) => void;

    act(() => listener({ mode: DRAW_POINT_MODE }));

    expect(map.dragPan.disable).not.toHaveBeenCalled();
  });

  it("listens for the missing pin image until unmount", () => {
    const map = createMockMap();
    const { unmount } = render(
      <SpatialSelectionTool map={map} showPointTool />
    );
    const listener = vi
      .mocked(map.on)
      .mock.calls.find(([event]) => event === "styleimagemissing")?.[1];
    expect(listener).toBeDefined();

    unmount();

    expect(map.off).toHaveBeenCalledWith("styleimagemissing", listener);
  });

  it("numbers points apart from boxes and removes one point", () => {
    const features = [
      { id: "box", type: "Feature", properties: {}, geometry: square },
      {
        id: "point",
        type: "Feature",
        properties: { selectionType: "point" },
        geometry: { type: "Point", coordinates: [150, -30] },
      },
      {
        id: "point-2",
        type: "Feature",
        properties: { selectionType: "point" },
        geometry: { type: "Point", coordinates: [151, -31] },
      },
    ];
    mocks.draw.getAll.mockReturnValue({ features });
    const onChangeFeatures = vi.fn();
    const user = userEvent.setup();
    render(
      <SpatialSelectionTool
        map={createMockMap()}
        onChangeFeatures={onChangeFeatures}
        showPointTool
      />
    );

    expect(screen.getByLabelText("Selection 1")).toBeInTheDocument();
    expect(screen.queryByLabelText("Selection 2")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Point 1")).toBeInTheDocument();
    expect(screen.getByLabelText("Point 2")).toBeInTheDocument();
    expect(onChangeFeatures).toHaveBeenLastCalledWith(
      features,
      expect.any(Function)
    );

    user.click(screen.getByRole("button", { name: "Remove point 1" }));

    return waitFor(() => {
      expect(mocks.draw.delete).toHaveBeenCalledWith("point");
    });
  });

  it("skips the empty point the tool keeps before a click", () => {
    mocks.draw.getAll.mockReturnValue({
      features: [
        {
          id: "empty",
          type: "Feature",
          properties: {},
          geometry: { type: "Point", coordinates: [] },
        },
      ],
    });
    const onChangeFeatures = vi.fn();
    render(
      <SpatialSelectionTool
        map={createMockMap()}
        onChangeFeatures={onChangeFeatures}
        showPointTool
      />
    );

    expect(onChangeFeatures).toHaveBeenLastCalledWith([], expect.any(Function));
    expect(screen.queryByLabelText("Point 1")).not.toBeInTheDocument();
  });
});
