import { describe, it, expect, vi, beforeEach } from "vitest";

// Global mock dispatch
const mockDispatch = vi.fn();
const capturedMapSignals: AbortSignal[] = [];

vi.mock("@/app/store/hooks", () => ({
  useAppDispatch: () => mockDispatch,
  useAppSelector: vi.fn((selector) =>
    selector({
      paramReducer: {
        layout: "LIST",
        sort: "RELEVANT",
        bbox: undefined,
        zoom: undefined,
      },
      searchReducer: { result: { total: 0 } },
      bookmarkList: { items: [], temporaryItem: undefined },
    })
  ),
}));

vi.mock("@/app/store/store", () => ({
  default: {
    getState: vi.fn().mockReturnValue({
      paramReducer: {
        layout: "LIST",
        sort: "RELEVANT",
        bbox: undefined,
        zoom: undefined,
      },
      searchReducer: { result: { total: 0 } },
      bookmarkList: { items: [], temporaryItem: undefined },
    }),
    subscribe: vi.fn(),
  },
  getComponentState: vi.fn((state) => state.paramReducer),
  getSearchQueryResult: vi.fn((state) => state.searchReducer),
}));

vi.mock("@/app/store/componentParamReducer", () => ({
  formatToUrlParam: vi.fn(() => "param=1"),
  unFlattenToParameterState: vi.fn(() => ({
    layout: "LIST",
    sort: "RELEVANT",
  })),
  updateFilterBBox: vi.fn(),
  updateLayout: vi.fn(),
  updateSort: vi.fn(),
  updateSortBy: vi.fn(),
  updateZoom: vi.fn(),
}));

vi.mock("@/app/store/searchReducer", () => ({
  createSearchParamFrom: vi.fn((param, overrides) => ({
    ...param,
    ...overrides,
  })),
  DEFAULT_SEARCH_MAP_SIZE: 100,
  DEFAULT_SEARCH_PAGE_SIZE: 10,
  fetchResultByUuidNoStore: vi.fn(() => ({
    unwrap: vi.fn().mockResolvedValue({ id: "test" }),
  })),
  fetchResultNoStore: vi.fn((params: { signal?: AbortSignal }) => {
    if (params?.signal) {
      capturedMapSignals.push(params.signal);
    }
    return { type: "search/fetchResultNoStore" };
  }),
  fetchResultWithStore: vi.fn(() => ({ abort: vi.fn() })),
  jsonToOGCCollections: vi.fn(() => ({ collections: [] })),
}));

vi.mock("@/app/store/bookmarkListReducer", () => ({
  on: vi.fn(),
  off: vi.fn(),
  setExpandedItem: vi.fn(),
  setTemporaryItem: vi.fn(),
}));

vi.mock("@turf/bbox-polygon", () => ({
  bboxPolygon: vi.fn().mockReturnValue({ type: "Polygon", coordinates: [] }),
}));

vi.mock("@turf/boolean-equal", () => ({
  booleanEqual: vi.fn().mockReturnValue(true),
}));

vi.mock("mapbox-gl", () => ({
  LngLatBounds: class {
    getNorthEast() {
      return { lng: 0, lat: 0 };
    }
    getSouthWest() {
      return { lng: 0, lat: 0 };
    }
  },
  MapEvent: {},
}));

vi.mock("../../../hooks/useBreakpoint", () => ({
  default: () => ({ isUnderLaptop: false, isMobile: false }),
}));

// Mock subcomponents to avoid rendering issues
vi.mock("../layout/ResultSection", () => ({
  default: () => <div>ResultSection</div>,
}));

vi.mock("../layout/MapSection", () => ({
  default: () => <div>MapSection</div>,
}));

import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import {
  MemoryRouter,
  Route,
  RouterProvider,
  Routes,
  createMemoryRouter,
} from "react-router-dom";
import SearchPage from "../SearchPage";
import { pageReferer } from "@/components/common/constants";
import { Provider } from "react-redux";
import store, { getSearchQueryResult } from "@/app/store/store";
import useRedirectSearch from "../../../hooks/useRedirectSearch";

describe("SearchPage with useRedirectSearch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedMapSignals.length = 0;
    vi.mocked(getSearchQueryResult).mockImplementation(
      (state: any) => state.searchReducer
    );
    vi.mocked(store.getState).mockReturnValue({
      paramReducer: {
        layout: "LIST",
        sort: "RELEVANT",
        bbox: undefined,
        zoom: undefined,
      },
      searchReducer: { result: { total: 0 } },
      bookmarkList: { items: [], temporaryItem: undefined },
    } as any);
    // Create some mock data so to proceed with function call then() --> finally() etc
    mockDispatch.mockImplementation(() => {
      return {
        abort: vi.fn(),
        unwrap: vi.fn().mockReturnValue(
          Promise.resolve([
            {
              properties: {
                centroid: [
                  [
                    {
                      source: "112.00000",
                      parsedValue: 112,
                    },
                    {
                      source: "-37.00000",
                      parsedValue: -37,
                    },
                  ],
                ],
              },
              id: "0015db7e-e684-7548-e053-08114f8cd4ad",
              links: [],
              itemType: "Collection",
            },
            {
              properties: {
                centroid: [
                  [
                    {
                      source: "147.25000",
                      parsedValue: 147.25,
                    },
                    {
                      source: "-18.50000",
                      parsedValue: -18.5,
                    },
                  ],
                ],
              },
              id: "003a7540-ce5d-431d-9c25-824a3b4aa200",
              links: [],
              itemType: "Collection",
            },
          ])
        ),
      };
    });
  });

  it("verifies repeat calls to useRedirectSearch trigger handleNavigation and searches", () => {
    // Any search param works as we do not doing search in this test
    const TestApp = () => (
      <MemoryRouter initialEntries={["/search?param=1"]}>
        <Provider store={store}>
          <Routes>
            <Route path="/search" element={<SearchPageWrapper />} />
          </Routes>
        </Provider>
      </MemoryRouter>
    );

    const SearchPageWrapper = () => {
      const redirectSearch = useRedirectSearch();
      return (
        <>
          <SearchPage />
          <button
            data-testid="local-test-button"
            onClick={() =>
              redirectSearch(pageReferer.SEARCH_PAGE_REFERER, true, true)
            }
          >
            Redirect
          </button>
        </>
      );
    };

    render(<TestApp />);

    // Initial mount triggers handleNavigation -> doListSearch -> 2 dispatches (withStore + noStore)
    expect(mockDispatch).toHaveBeenCalledTimes(2);

    // First click
    const button = screen.getByTestId("local-test-button");
    fireEvent.click(button);

    // Another handleNavigation -> another 2 dispatches
    return waitFor(() => expect(mockDispatch).toHaveBeenCalledTimes(4), {
      timeout: 2000,
    }).then(() => {
      // Second click (repeat)
      fireEvent.click(button);

      // Yet another 2 dispatches
      return waitFor(() => expect(mockDispatch).toHaveBeenCalledTimes(6));
    });
  });

  it("keeps the detail-return map search alive across a no-search history rewrite", async () => {
    vi.mocked(store.getState).mockReturnValue({
      paramReducer: {
        layout: "LIST",
        sort: "RELEVANT",
        bbox: undefined,
        zoom: undefined,
      },
      // Existing list results → DETAIL_PAGE_REFERER only starts a map search.
      searchReducer: { result: { total: 2 } },
      bookmarkList: { items: [], temporaryItem: undefined },
    } as any);

    const TestApp = () => (
      <MemoryRouter
        initialEntries={[
          {
            pathname: "/search",
            search: "?param=1",
            state: {
              fromNavigate: true,
              requireSearch: false,
              referer: pageReferer.DETAIL_PAGE_REFERER,
            },
          },
        ]}
      >
        <Provider store={store}>
          <Routes>
            <Route path="/search" element={<SearchPageWrapper />} />
          </Routes>
        </Provider>
      </MemoryRouter>
    );

    const SearchPageWrapper = () => {
      const redirectSearch = useRedirectSearch();
      return (
        <>
          <SearchPage />
          <button
            data-testid="history-rewrite-button"
            onClick={() =>
              redirectSearch(pageReferer.SEARCH_PAGE_REFERER, true, false)
            }
          >
            Rewrite
          </button>
        </>
      );
    };

    render(<TestApp />);

    await waitFor(() => expect(capturedMapSignals.length).toBeGreaterThan(0));
    const detailReturnSignals = [...capturedMapSignals];

    fireEvent.click(screen.getByTestId("history-rewrite-button"));

    await waitFor(() => {
      expect(detailReturnSignals.some((signal) => signal.aborted)).toBe(false);
    });
  });

  it("cancels an in-flight search as soon as navigation leaves search", async () => {
    mockDispatch.mockImplementation(() => ({
      abort: vi.fn(),
      unwrap: () => new Promise(() => undefined),
    }));

    const router = createMemoryRouter(
      [
        { path: "/search", element: <SearchPage /> },
        {
          path: "/",
          loader: () => new Promise(() => undefined),
          element: <div>home</div>,
        },
      ],
      { initialEntries: ["/search?param=1"] }
    );

    render(
      <Provider store={store}>
        <RouterProvider router={router} />
      </Provider>
    );

    await waitFor(() => {
      const latest = capturedMapSignals.at(-1);
      expect(latest).toBeDefined();
      expect(latest?.aborted).toBe(false);
    });
    const activeSignals = capturedMapSignals.filter(
      (signal) => !signal.aborted
    );

    await act(async () => {
      void router.navigate("/");
    });

    expect(activeSignals.every((signal) => signal.aborted)).toBe(true);
    expect(router.state.location.pathname).toBe("/search");
  });
});
