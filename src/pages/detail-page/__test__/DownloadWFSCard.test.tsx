import { describe, it, expect, vi, beforeEach, beforeAll } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { ThemeProvider, createTheme } from "@mui/material/styles";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AppLocalizationProvider } from "@/app/providers/AppLocalizationProvider";

beforeAll(() => {
  window.scrollTo = vi.fn();
});

// Same stub as DownloadCloudOptimisedCard.test.tsx so the two card tests query
// their dropdowns the same way
vi.mock("@/pages/detail-page/features/download/DownloadSelect", () => ({
  default: ({ label, labelAdornment, items, value, onSelectCallback }: any) => (
    <div>
      <label>{label}</label>
      {labelAdornment}
      <select
        data-testid={`select-${label.toLowerCase().replace(/\s+/g, "-")}`}
        value={value || (items && items[0]?.value)}
        onChange={(e) => onSelectCallback?.(e.target.value)}
      >
        {items?.map((item: any) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </select>
    </div>
  ),
}));

// Stubbed out to keep the card isolated from the subsetting tree, and to expose
// hideInfoMessage (which only hides the source message during downloads) as an
// assertable attribute
vi.mock("@/pages/detail-page/features/download/DownloadSubsetting", () => ({
  default: ({ hideInfoMessage }: any) => (
    <div
      data-testid="download-subsetting"
      data-hide-info-message={String(!!hideInfoMessage)}
    />
  ),
}));

vi.mock("@/hooks/useWFSDownload", async (importOriginal) => {
  const actual = (await importOriginal()) as any;
  return { ...actual, default: vi.fn() };
});

vi.mock("@/hooks/useEstimateSize", async (importOriginal) => {
  const actual = (await importOriginal()) as any;
  return { ...actual, default: vi.fn() };
});

vi.mock("@/app/store/hooks", async (importOriginal) => {
  const actual = (await importOriginal()) as any;
  return { ...actual, useAppDispatch: vi.fn() };
});

import DownloadWFSCard from "@/pages/detail-page/features/download/DownloadWFSCard";
import useWFSDownload, { DownloadStatus } from "@/hooks/useWFSDownload";
import useEstimateSize from "@/hooks/useEstimateSize";
import { useAppDispatch } from "@/app/store/hooks";
import store from "@/app/store/store";
import {
  LARGE_DOWNLOAD_BYTES,
  EXTRA_LARGE_DOWNLOAD_BYTES,
} from "@/pages/detail-page/features/download/constants";
import { DownloadSizeWarningLevel } from "@/pages/detail-page/features/download/DownloadSizeWarning";

const theme = createTheme();
const TEST_UUID = "test-uuid";

const WARNING_TEST_ID = "download-size-warning";
const DOWNLOAD_BUTTON_TEST_ID = "download-button";

const mockLayers = [
  { name: "layer-one", title: "Layer One" },
  { name: "layer-two", title: "Layer Two" },
];

// Kept stable across renders: both are in the effect dependency arrays of the
// card, so fresh mocks each render would re-trigger fetch/estimate endlessly
const mockStartDownload = vi.fn();
const mockCancelDownload = vi.fn();
const mockEstimateSize = vi.fn();
const mockCancelEstimate = vi.fn();
const mockDispatch = vi.fn();
const mockOnWFSAvailabilityChange = vi.fn();
const mockGetAndSetDownloadConditions = vi.fn();
const mockRemoveDownloadCondition = vi.fn();

// Mutated per test to drive the download / estimate state the card reacts to
let downloadState: { isDownloading: boolean };
let estimateState: {
  isEstimating: boolean;
  estimatedSizeBytes: number | null;
  estimateFailed: boolean;
};

// Assertions target data-warning-level rather than the message copy, which is a
// first-pass wording still to be reviewed by the designer
const expectWarningLevel = (level: DownloadSizeWarningLevel) =>
  expect(screen.getByTestId(WARNING_TEST_ID)).toHaveAttribute(
    "data-warning-level",
    level
  );

const renderComponent = (
  uuid: string | undefined = TEST_UUID,
  isImosOnly?: boolean,
  collectionTitle?: string
) =>
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[`/details/${TEST_UUID}`]}>
        <ThemeProvider theme={theme}>
          <AppLocalizationProvider>
            <Routes>
              <Route
                path="/details/:uuid"
                element={
                  <DownloadWFSCard
                    uuid={uuid}
                    collectionTitle={collectionTitle}
                    downloadConditions={[]}
                    getAndSetDownloadConditions={
                      mockGetAndSetDownloadConditions
                    }
                    removeDownloadCondition={mockRemoveDownloadCondition}
                    onWFSAvailabilityChange={mockOnWFSAvailabilityChange}
                    isImosOnly={isImosOnly}
                  />
                }
              />
            </Routes>
          </AppLocalizationProvider>
        </ThemeProvider>
      </MemoryRouter>
    </Provider>
  );

describe("DownloadWFSCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    downloadState = { isDownloading: false };
    estimateState = {
      isEstimating: false,
      estimatedSizeBytes: null,
      estimateFailed: false,
    };

    mockDispatch.mockReturnValue({
      abort: vi.fn(),
      unwrap: () => Promise.resolve(mockLayers),
    });
    vi.mocked(useAppDispatch).mockReturnValue(mockDispatch as any);

    vi.mocked(useWFSDownload).mockImplementation(
      () =>
        ({
          downloadingStatus: "idle",
          downloadedBytes: 0,
          progressMessage: "",
          startDownload: mockStartDownload,
          cancelDownload: mockCancelDownload,
          isDownloading: downloadState.isDownloading,
        }) as any
    );

    vi.mocked(useEstimateSize).mockImplementation(
      () =>
        ({
          ...estimateState,
          estimateSize: mockEstimateSize,
          cancelEstimate: mockCancelEstimate,
        }) as any
    );
  });

  it("should render with format selection and data selection dropdowns", async () => {
    renderComponent();

    expect(screen.getByText("Format Selection")).toBeInTheDocument();
    expect(screen.getByText("Data Selection")).toBeInTheDocument();
    expect(screen.getByTestId(DOWNLOAD_BUTTON_TEST_ID)).toBeInTheDocument();

    await waitFor(() => {
      expect(mockOnWFSAvailabilityChange).toHaveBeenCalledWith(true);
    });
  });

  it("should populate data selection from the fetched layers and preselect the first", async () => {
    renderComponent();

    const dataSelect = (await screen.findByTestId(
      "select-data-selection"
    )) as HTMLSelectElement;

    await waitFor(() => {
      expect(dataSelect.querySelectorAll("option")).toHaveLength(2);
    });

    const options = dataSelect.querySelectorAll("option");
    expect(options[0].textContent).toBe("Layer One");
    expect(options[1].textContent).toBe("Layer Two");
    expect(dataSelect.value).toBe("layer-one");
  });

  it("should report WFS as unavailable when no layers come back", async () => {
    mockDispatch.mockReturnValue({
      abort: vi.fn(),
      unwrap: () => Promise.resolve([]),
    });

    renderComponent();

    await waitFor(() => {
      expect(mockOnWFSAvailabilityChange).toHaveBeenCalledWith(false);
    });
  });

  it("should report WFS as unavailable when the layers fetch fails", async () => {
    mockDispatch.mockReturnValue({
      abort: vi.fn(),
      unwrap: () => Promise.reject(new Error("GeoServer is down")),
    });

    renderComponent();

    await waitFor(() => {
      expect(mockOnWFSAvailabilityChange).toHaveBeenCalledWith(false);
    });
  });

  it("should ignore layers that come back after the card is gone", async () => {
    let answer: (layers: typeof mockLayers) => void = () => {};
    const abort = vi.fn();
    mockDispatch.mockReturnValue({
      abort,
      unwrap: () => new Promise((resolve) => (answer = resolve)),
    });

    const { unmount } = renderComponent();
    unmount();
    // The request already finished, so abort cannot stop it
    answer(mockLayers);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(abort).toHaveBeenCalled();
    expect(mockOnWFSAvailabilityChange).not.toHaveBeenCalled();
  });

  it("should show no warning and keep the download enabled for a small estimate", async () => {
    estimateState.estimatedSizeBytes = 1024;

    renderComponent();

    await waitFor(() => {
      expect(screen.getByTestId(DOWNLOAD_BUTTON_TEST_ID)).toBeEnabled();
    });
    expect(screen.queryByTestId(WARNING_TEST_ID)).not.toBeInTheDocument();
  });

  it("should warn but keep the download enabled at the large threshold", async () => {
    estimateState.estimatedSizeBytes = LARGE_DOWNLOAD_BYTES;

    renderComponent();

    await waitFor(() => expectWarningLevel(DownloadSizeWarningLevel.LARGE));
    expect(screen.getByTestId(DOWNLOAD_BUTTON_TEST_ID)).toBeEnabled();
  });

  it("should warn and disable the download at the extra large threshold", async () => {
    estimateState.estimatedSizeBytes = EXTRA_LARGE_DOWNLOAD_BYTES;

    renderComponent();

    await waitFor(() =>
      expectWarningLevel(DownloadSizeWarningLevel.EXTRA_LARGE)
    );
    expect(screen.getByTestId(DOWNLOAD_BUTTON_TEST_ID)).toBeDisabled();
  });

  it("should warn but keep the download enabled when the estimate failed", async () => {
    estimateState.estimateFailed = true;

    renderComponent();

    await waitFor(() =>
      expectWarningLevel(DownloadSizeWarningLevel.ESTIMATE_FAILED)
    );
    expect(screen.getByTestId(DOWNLOAD_BUTTON_TEST_ID)).toBeEnabled();
  });

  it("should hide the warning while a download is in progress", async () => {
    estimateState.estimatedSizeBytes = EXTRA_LARGE_DOWNLOAD_BYTES;
    downloadState.isDownloading = true;

    renderComponent();

    await waitFor(() => {
      expect(screen.getByTestId("download-subsetting")).toBeInTheDocument();
    });
    expect(screen.queryByTestId(WARNING_TEST_ID)).not.toBeInTheDocument();
  });

  it("should keep the source message visible while a size warning is showing", async () => {
    estimateState.estimatedSizeBytes = LARGE_DOWNLOAD_BYTES;

    renderComponent();

    await waitFor(() => expectWarningLevel(DownloadSizeWarningLevel.LARGE));
    expect(screen.getByTestId("download-subsetting")).toHaveAttribute(
      "data-hide-info-message",
      "false"
    );
  });

  it("should keep the subsetting info message when there is no size warning", async () => {
    estimateState.estimatedSizeBytes = 1024;

    renderComponent();

    await waitFor(() => {
      expect(screen.getByTestId("download-subsetting")).toHaveAttribute(
        "data-hide-info-message",
        "false"
      );
    });
  });

  it("should show an IMOS tag next to Data Selection when the collection's dataset_group is exactly ['imos']", async () => {
    renderComponent(TEST_UUID, true);

    await waitFor(() => {
      expect(screen.getByTestId("label-chip-IMOS")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("label-chip-External")).not.toBeInTheDocument();
  });

  it("should show an External tag next to Data Selection when the collection is not IMOS-only, since WFS is served by an external Geoserver", async () => {
    renderComponent(TEST_UUID, false);

    await waitFor(() => {
      expect(screen.getByTestId("label-chip-External")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("label-chip-IMOS")).not.toBeInTheDocument();
  });
  describe("download file name", () => {
    const COLLECTION_TITLE = "IMOS - Argo Profiles";
    const DATA_SELECT_TEST_ID = "select-data-selection";

    // startDownload(uuid, layerName, downloadConditions, fileName)
    const fileNamesPassedToStartDownload = () =>
      mockStartDownload.mock.calls.map((call) => call[3]);

    it("should append the selected layer so switching layers does not reuse the same file name", () => {
      renderComponent(TEST_UUID, true, COLLECTION_TITLE);

      return waitFor(() => screen.findByTestId(DATA_SELECT_TEST_ID))
        .then(() => {
          userEvent.click(screen.getByTestId(DOWNLOAD_BUTTON_TEST_ID));
          return waitFor(() =>
            expect(mockStartDownload).toHaveBeenCalledTimes(1)
          );
        })
        .then(() => {
          userEvent.selectOptions(
            screen.getByTestId(DATA_SELECT_TEST_ID),
            "layer-two"
          );
          return waitFor(() =>
            expect(
              (screen.getByTestId(DATA_SELECT_TEST_ID) as HTMLSelectElement)
                .value
            ).toBe("layer-two")
          );
        })
        .then(() => {
          userEvent.click(screen.getByTestId(DOWNLOAD_BUTTON_TEST_ID));
          return waitFor(() =>
            expect(mockStartDownload).toHaveBeenCalledTimes(2)
          );
        })
        .then(() => {
          expect(fileNamesPassedToStartDownload()).toEqual([
            "IMOS_-_Argo_Profiles-Layer_One.csv",
            "IMOS_-_Argo_Profiles-Layer_Two.csv",
          ]);
        });
    });

    it("should use the collection title alone when the collection has a single layer", () => {
      mockDispatch.mockReturnValue({
        abort: vi.fn(),
        unwrap: () => Promise.resolve([{ name: "only-layer", title: "Only" }]),
      });

      renderComponent(TEST_UUID, true, COLLECTION_TITLE);

      return waitFor(() => screen.findByTestId(DATA_SELECT_TEST_ID))
        .then(() => {
          userEvent.click(screen.getByTestId(DOWNLOAD_BUTTON_TEST_ID));
          return waitFor(() =>
            expect(mockStartDownload).toHaveBeenCalledTimes(1)
          );
        })
        .then(() => {
          expect(fileNamesPassedToStartDownload()).toEqual([
            "IMOS_-_Argo_Profiles.csv",
          ]);
        });
    });

    it("should fall back to the layer name when two layers share a title, so the file names still differ", () => {
      mockDispatch.mockReturnValue({
        abort: vi.fn(),
        unwrap: () =>
          Promise.resolve([
            { name: "imos:layer_one", title: "Shared title" },
            { name: "imos:layer_two", title: "Shared title" },
          ]),
      });

      renderComponent(TEST_UUID, true, COLLECTION_TITLE);

      return waitFor(() => screen.findByTestId(DATA_SELECT_TEST_ID))
        .then(() => {
          userEvent.click(screen.getByTestId(DOWNLOAD_BUTTON_TEST_ID));
          return waitFor(() =>
            expect(mockStartDownload).toHaveBeenCalledTimes(1)
          );
        })
        .then(() => {
          userEvent.selectOptions(
            screen.getByTestId(DATA_SELECT_TEST_ID),
            "imos:layer_two"
          );
          return waitFor(() =>
            expect(
              (screen.getByTestId(DATA_SELECT_TEST_ID) as HTMLSelectElement)
                .value
            ).toBe("imos:layer_two")
          );
        })
        .then(() => {
          userEvent.click(screen.getByTestId(DOWNLOAD_BUTTON_TEST_ID));
          return waitFor(() =>
            expect(mockStartDownload).toHaveBeenCalledTimes(2)
          );
        })
        .then(() => {
          expect(fileNamesPassedToStartDownload()).toEqual([
            "IMOS_-_Argo_Profiles-imos_layer_one.csv",
            "IMOS_-_Argo_Profiles-imos_layer_two.csv",
          ]);
        });
    });
  });

  describe("download status toast", () => {
    const ERROR_MESSAGE =
      "The time filter can't be applied to this download because of a data issue.";
    const SUPPORT_LINK_TEST_ID = "download-support-email-link";

    // The card opens the toast through the callback it gives the hook
    let openToast: (() => void) | undefined;
    const mockDownloadStatus = (status: DownloadStatus, message: string) =>
      vi.mocked(useWFSDownload).mockImplementation((onCallback) => {
        openToast = onCallback;
        return {
          downloadingStatus: status,
          downloadedBytes: 0,
          progressMessage: message,
          startDownload: mockStartDownload,
          cancelDownload: mockCancelDownload,
          isDownloading: false,
        } as any;
      });

    it("should add the support email link to an error", async () => {
      mockDownloadStatus(DownloadStatus.ERROR, ERROR_MESSAGE);
      renderComponent();
      act(() => openToast?.());

      const alert = await screen.findByTestId("download-status-alert");
      expect(alert).toHaveTextContent(ERROR_MESSAGE);
      expect(alert).toHaveTextContent("Please contact info@aodn.org.au.");
      expect(screen.getByTestId(SUPPORT_LINK_TEST_ID)).toHaveAttribute(
        "href",
        "mailto:info@aodn.org.au"
      );
    });

    it("should not add the support email link when the download completes", async () => {
      mockDownloadStatus(DownloadStatus.COMPLETED, "Download completed");
      renderComponent();
      act(() => openToast?.());

      await screen.findByTestId("download-status-alert");
      expect(
        screen.queryByTestId(SUPPORT_LINK_TEST_ID)
      ).not.toBeInTheDocument();
    });
  });
});
