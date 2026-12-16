import {
  render,
  screen,
  cleanup,
  waitFor,
  within,
} from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { Provider } from "react-redux";
import { describe, expect, it, vi } from "vitest";
import store from "@/app/store/store";
import {
  clearComponentParam,
  updateHasData,
  updateDatasetGroup,
  updateParameterVocabs,
  updatePlatform,
  updateUpdateFreq,
  updateFilterStaticAreas,
  updateSearchText,
  updateDateTimeFilterRange,
} from "@/app/store/componentParamReducer";
import {
  fetchMarineParkOptions,
  BoundaryName,
} from "@/components/map/mapbox/layers/staticLayerOptions";
import { server } from "@/__mocks__/server";
import { ThemeProvider } from "@mui/material/styles";
import AppTheme from "@/styles/theme";

const theme = AppTheme;
const clearAllMock = () => {
  store.dispatch(updateParameterVocabs([]));
  store.dispatch(updateDatasetGroup(undefined));
  store.dispatch(updateHasData(undefined));
  store.dispatch(updatePlatform([]));
  store.dispatch(updateUpdateFreq(undefined));
};

vi.mock("@/hooks/useBreakpoint", () => ({
  default: () => ({ isMobile: false }),
}));

const mockLocation = {
  pathname: "/",
  search: "",
  hash: "",
  state: null as unknown,
  key: "default",
};

// Set in beforeEach. Back/forward and refresh give POP.
const mockNavigation = {} as { type: NavigationType };

// Mock react-router-dom with the mutable location
vi.mock(import("react-router-dom"), async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    useLocation: () => mockLocation,
    useNavigationType: () => mockNavigation.type,
  };
});

import { BrowserRouter as Router, NavigationType } from "react-router-dom";
import { pageReferer } from "@/components/common/constants";
import * as useRedirectSearchModule from "@/hooks/useRedirectSearch";
import Searchbar from "@/components/search/Searchbar";
import { PARAMETER_VOCABS } from "@/__mocks__/data/PARAMETER_VOCABS";
import { encodeParam } from "@/utils/UrlUtils";
import { SearchKeys } from "@/components/search/constants";

const FILTER_CHUNK_TIMEOUT_MS = 5000;

const getFilterButtonDot = () =>
  screen
    .getByTestId("searchbar-button-badge-Filter")
    .querySelector(".MuiBadge-badge");

const getTabBadge = (tabName: string) =>
  screen
    .getByRole("tab", { name: tabName })
    .parentElement?.querySelector(".MuiBadge-badge");

const openParameterFilters = async () => {
  await userEvent.click(screen.getByTestId("filtersBtn"));
  // Popper mounts first; Filters is a lazy chunk (Suspense fallback is null).
  const popup = await screen.findByTestId(
    "searchbar-popup",
    {},
    { timeout: FILTER_CHUNK_TIMEOUT_MS }
  );
  const parameterPanel = await within(popup).findByTestId(
    "tab-panel-Parameters",
    {},
    { timeout: FILTER_CHUNK_TIMEOUT_MS }
  );
  return { popup, parameterPanel };
};

describe("Searchbar", () => {
  beforeAll(async () => {
    // Mock scrollIntoView
    window.HTMLElement.prototype.scrollIntoView = vi.fn();

    // Mock window.scrollTo
    window.scrollTo = vi.fn();
    server.listen();
    // Warm the lazy Filters chunk so Suspense does not race findBy timeouts.
    await import("@/components/filter/Filters");
  });

  beforeEach(() => {
    // Reset mock location to default before each test
    mockLocation.pathname = "/";
    mockLocation.search = "";
    mockLocation.state = null;
    mockNavigation.type = NavigationType.Pop;

    // Cleanup redux before each test
    store.dispatch(clearComponentParam());
    clearAllMock();
  });

  afterEach(() => {
    cleanup();
    server.resetHandlers();
    vi.clearAllMocks();
  });

  afterAll(() => {
    server.close();
  });

  it("renders searchbar", () => {
    render(
      <Provider store={store}>
        <ThemeProvider theme={theme}>
          <Router>
            <Searchbar />
          </Router>
        </ThemeProvider>
      </Provider>
    );

    expect(screen.getByTestId("CloseIcon")).toBeInTheDocument();
    expect(screen.getByTestId("DateRangeIcon")).toBeInTheDocument();
    expect(screen.getByTestId("PlaceIcon")).toBeInTheDocument();
    expect(screen.getByTestId("TuneIcon")).toBeInTheDocument();
    expect(screen.getByTestId("SearchIcon")).toBeInTheDocument();
  });

  it("should render the filter popup - parameters correctly", async () => {
    render(
      <Provider store={store}>
        <ThemeProvider theme={theme}>
          <Router>
            <Searchbar />
          </Router>
        </ThemeProvider>
      </Provider>
    );

    const { popup, parameterPanel } = await openParameterFilters();

    // Check if the first tab - "Parameters" is present in the popup
    expect(screen.getByText("Parameters")).toBeInTheDocument();

    // By default, the first tab - "Parameters" should be selected
    // Check if the first tab - "Parameters" is selected
    const parametersTab = within(popup).getByText("Parameters");
    expect(parametersTab).toHaveAttribute("aria-selected", "true");

    // Check if there is a button with the name "Acoustics" (which comes from mock vocabs data) in the parameters tab
    expect(
      await within(parameterPanel).findByRole("button", {
        name: "Acoustics",
      })
    ).toBeInTheDocument();
  });

  it("should render correct number of selected parameters", async () => {
    render(
      <Provider store={store}>
        <ThemeProvider theme={theme}>
          <Router>
            <Searchbar />
          </Router>
        </ThemeProvider>
      </Provider>
    );

    const { parameterPanel } = await openParameterFilters();

    // User click on two parameter buttons "Acoustics" and "Air-Sea Fluxes"
    const parameterButton1 = await within(parameterPanel).findByRole("button", {
      name: "Acoustics",
    });
    await userEvent.click(parameterButton1);

    const parameterButton2 = await within(parameterPanel).findByRole("button", {
      name: "Air-Sea Fluxes",
    });
    await userEvent.click(parameterButton2);

    // Wait for the parameter buttons to be selected
    await waitFor(() => {
      expect(parameterButton1).toHaveAttribute("aria-pressed", "true");
      expect(parameterButton2).toHaveAttribute("aria-pressed", "true");
    });

    // The filter button shows a dot and the Parameters tab counts the selection
    expect(getFilterButtonDot()).not.toHaveClass("MuiBadge-invisible");
    await waitFor(() =>
      expect(getTabBadge("Parameters")).toHaveTextContent("2")
    );
  });

  // Redux to UI flow: make sure the searchbar states are updated correctly across pages given redux states
  it("should render correct badge number and selected parameter button given redux states", async () => {
    render(
      <Provider store={store}>
        <ThemeProvider theme={theme}>
          <Router>
            <Searchbar />
          </Router>
        </ThemeProvider>
      </Provider>
    );

    // Mock redux states with mock data
    store.dispatch(
      updateParameterVocabs([
        PARAMETER_VOCABS[0].narrower[0],
        PARAMETER_VOCABS[0].narrower[1],
      ])
    );

    // The filter button shows a dot once filters are selected
    await waitFor(() =>
      expect(getFilterButtonDot()).not.toHaveClass("MuiBadge-invisible")
    );

    const { parameterPanel } = await openParameterFilters();

    // The Parameters tab counts the selected parameters
    await waitFor(() =>
      expect(getTabBadge("Parameters")).toHaveTextContent("2")
    );

    // Get the parameter buttons "Air pressure" and "Visibility" which are selected
    const parameterButton1 = await within(parameterPanel).findByRole("button", {
      name: PARAMETER_VOCABS[0].narrower[0].label,
    });
    const parameterButton2 = await within(parameterPanel).findByRole("button", {
      name: PARAMETER_VOCABS[0].narrower[1].label,
    });

    // Wait for the parameter buttons to be selected
    await waitFor(() => {
      expect(parameterButton1).toHaveAttribute("aria-pressed", "true");
      expect(parameterButton2).toHaveAttribute("aria-pressed", "true");
    });
  });

  // URL to Redux flow: make sure the searchbar states are updated correctly from URL parameters
  it("should handle URL with bbox parameters correctly", () => {
    mockLocation.pathname = "/search";
    mockLocation.search =
      "?" +
      encodeParam(
        "datasetGroup=imos&zoom=3.5&bbox.type=Feature&bbox.bbox.0=104&bbox.bbox.1=-43&bbox.bbox.2=163&bbox.bbox.3=-8&bbox.geometry.type=Polygon&bbox.geometry.coordinates.0.0.0=104&bbox.geometry.coordinates.0.0.1=-43&bbox.geometry.coordinates.0.1.0=163&bbox.geometry.coordinates.0.1.1=-43&bbox.geometry.coordinates.0.2.0=163&bbox.geometry.coordinates.0.2.1=-8&bbox.geometry.coordinates.0.3.0=104&bbox.geometry.coordinates.0.3.1=-8&bbox.geometry.coordinates.0.4.0=104&bbox.geometry.coordinates.0.4.1=-43&hasCOData=false"
      );

    render(
      <Provider store={store}>
        <ThemeProvider theme={theme}>
          <Router>
            <Searchbar />
          </Router>
        </ThemeProvider>
      </Provider>
    );

    return waitFor(() => {
      const state = store.getState();
      const paramReducer = state.paramReducer;

      // Verify boolean conversion works in complex URL
      expect(paramReducer.hasCOData).toBe(false);
      expect(typeof paramReducer.hasCOData).toBe("boolean");
      expect(paramReducer?.datasetGroup).toBe(SearchKeys.IMOS);
      expect(typeof paramReducer.datasetGroup).toBe("string");

      // Verify bbox is properly reconstructed
      expect(paramReducer.bbox).toBeDefined();
      expect(paramReducer.bbox?.type).toBe("Feature");
      expect(paramReducer.bbox?.geometry.type).toBe("Polygon");
      expect(paramReducer.bbox?.bbox).toEqual([104, -43, 163, -8]);

      // Verify numeric values
      expect(paramReducer.zoom).toBe(3.5);
      expect(typeof paramReducer.zoom).toBe("number");
    });
  });

  it("ignores the landing page's own URL params, like ?featured=", () => {
    mockLocation.pathname = "/";
    mockLocation.search = "?featured=aims";
    const tree = () => (
      <Provider store={store}>
        <ThemeProvider theme={theme}>
          <Router>
            <Searchbar />
          </Router>
        </ThemeProvider>
      </Provider>
    );
    const { rerender } = render(tree());
    store.dispatch(updateSearchText("temperature"));

    // A Featured Datasets tab click changes only the landing page URL
    mockLocation.search = "?featured=ga&section=featured-datasets";
    rerender(tree());

    const state = store.getState().paramReducer;
    expect(state.searchText).toBe("temperature");
    expect(state).not.toHaveProperty("featured");
    expect(state).not.toHaveProperty("section");
  });

  // The search page copies Redux into the URL after a map search. React can
  // apply it late, after the user picked more filters.
  const NEW_RANGE = { start: 1765756800000, end: 1797379199999 };
  it.each([
    {
      name: "ignores a late URL copy from the search page",
      navigationType: NavigationType.Replace,
      expected: { datasetGroup: SearchKeys.CSIRO, range: NEW_RANGE },
    },
    {
      name: "still reads that URL on back/forward or refresh (POP)",
      navigationType: NavigationType.Pop,
      expected: { datasetGroup: SearchKeys.IMOS, range: {} },
    },
  ])("$name", ({ navigationType, expected }) => {
    mockLocation.pathname = "/search";
    const tree = () => (
      <Provider store={store}>
        <ThemeProvider theme={theme}>
          <Router>
            <Searchbar />
          </Router>
        </ThemeProvider>
      </Provider>
    );
    const { rerender } = render(tree());

    // Filters picked after the URL copy was made
    store.dispatch(updateDatasetGroup(SearchKeys.CSIRO));
    store.dispatch(updateDateTimeFilterRange(NEW_RANGE));

    // The older URL copy, with another organisation and no date
    mockNavigation.type = navigationType;
    mockLocation.state = {
      fromNavigate: true,
      requireSearch: false,
      referer: pageReferer.SEARCH_PAGE_REFERER,
    };
    mockLocation.search = "?" + encodeParam("datasetGroup=imos&zoom=3.5");
    rerender(tree());

    const state = store.getState().paramReducer;
    expect(state.datasetGroup).toBe(expected.datasetGroup);
    expect(state.dateTimeFilterRange).toEqual(expected.range);
  });

  it("should render active filter chips with correct labels even when loaded from URL parameters (which parses ID to number)", async () => {
    vi.mocked(fetchMarineParkOptions).mockResolvedValue([
      {
        boundaryName: BoundaryName.AUSTRALIAN_MARINE_PARKS,
        label: "Apollo Marine Park",
        value: "3",
      },
    ]);

    render(
      <Provider store={store}>
        <ThemeProvider theme={theme}>
          <Router>
            <Searchbar />
          </Router>
        </ThemeProvider>
      </Provider>
    );

    // Mock staticAreas where value is parsed as a number (3) instead of string ("3")
    store.dispatch(
      updateFilterStaticAreas([
        {
          boundaryName: BoundaryName.AUSTRALIAN_MARINE_PARKS,
          value: 3 as any,
        },
      ])
    );

    // Wait for the chip to be rendered with the correct label
    await waitFor(() => {
      expect(
        screen.getByText("Area: Apollo Marine Park (AMP)")
      ).toBeInTheDocument();
    });
  });

  it("should only delete the clicked chip when multiple static areas of the same boundary type are active", async () => {
    const user = userEvent.setup();

    vi.mocked(fetchMarineParkOptions).mockResolvedValue([
      {
        boundaryName: BoundaryName.AUSTRALIAN_MARINE_PARKS,
        label: "Apollo Marine Park",
        value: "3",
      },
      {
        boundaryName: BoundaryName.AUSTRALIAN_MARINE_PARKS,
        label: "Beagle Marine Park",
        value: "4",
      },
    ]);

    render(
      <Provider store={store}>
        <ThemeProvider theme={theme}>
          <Router>
            <Searchbar />
          </Router>
        </ThemeProvider>
      </Provider>
    );

    store.dispatch(
      updateFilterStaticAreas([
        {
          boundaryName: BoundaryName.AUSTRALIAN_MARINE_PARKS,
          value: "3",
        },
        {
          boundaryName: BoundaryName.AUSTRALIAN_MARINE_PARKS,
          value: "4",
        },
      ])
    );

    // Wait for both chips to be rendered
    await waitFor(() => {
      expect(
        screen.getByText("Area: Apollo Marine Park (AMP)")
      ).toBeInTheDocument();
      expect(
        screen.getByText("Area: Beagle Marine Park (AMP)")
      ).toBeInTheDocument();
    });

    // Find and click the delete button for "Apollo Marine Park"
    const apolloChip = screen
      .getByText("Area: Apollo Marine Park (AMP)")
      .closest(".MuiChip-root") as HTMLElement;
    expect(apolloChip).toBeInTheDocument();
    const deleteButton = within(apolloChip).getByTestId("CloseIcon");
    await user.click(deleteButton);

    // Apollo Marine Park should be gone, but Beagle Marine Park should remain!
    await waitFor(() => {
      expect(
        screen.queryByText("Area: Apollo Marine Park (AMP)")
      ).not.toBeInTheDocument();
      expect(
        screen.getByText("Area: Beagle Marine Park (AMP)")
      ).toBeInTheDocument();
    });
  });

  it("should trigger a search redirect when a chip is deleted on the search page", async () => {
    mockLocation.pathname = "/search";

    const user = userEvent.setup();
    const redirectSearchSpy = vi.fn();
    vi.spyOn(useRedirectSearchModule, "default").mockReturnValue(
      redirectSearchSpy
    );

    render(
      <Provider store={store}>
        <ThemeProvider theme={theme}>
          <Router>
            <Searchbar />
          </Router>
        </ThemeProvider>
      </Provider>
    );

    // Dispatch some state, e.g. Downloadable datasets filter (hasCOData)
    store.dispatch(updateHasData(true));

    // Wait for the chip to render
    await waitFor(() => {
      expect(screen.getByText("Downloadable datasets")).toBeInTheDocument();
    });

    // Find and click the delete button for the Downloadable datasets chip
    const chip = screen
      .getByText("Downloadable datasets")
      .closest(".MuiChip-root") as HTMLElement;
    expect(chip).toBeInTheDocument();
    const deleteButton = within(chip).getByTestId("CloseIcon");
    await user.click(deleteButton);

    // Verify redirectSearch was invoked!
    expect(redirectSearchSpy).toHaveBeenCalled();
  });

  it("should NOT trigger a search redirect when a chip is deleted on the landing page", async () => {
    mockLocation.pathname = "/";

    const user = userEvent.setup();
    const redirectSearchSpy = vi.fn();
    vi.spyOn(useRedirectSearchModule, "default").mockReturnValue(
      redirectSearchSpy
    );

    render(
      <Provider store={store}>
        <ThemeProvider theme={theme}>
          <Router>
            <Searchbar />
          </Router>
        </ThemeProvider>
      </Provider>
    );

    store.dispatch(updateHasData(true));

    await waitFor(() => {
      expect(screen.getByText("Downloadable datasets")).toBeInTheDocument();
    });

    const chip = screen
      .getByText("Downloadable datasets")
      .closest(".MuiChip-root") as HTMLElement;
    expect(chip).toBeInTheDocument();
    const deleteButton = within(chip).getByTestId("CloseIcon");
    await user.click(deleteButton);

    // Chip should be removed but no redirect should occur
    await waitFor(() => {
      expect(
        screen.queryByText("Downloadable datasets")
      ).not.toBeInTheDocument();
    });
    expect(redirectSearchSpy).not.toHaveBeenCalled();
  });
});
