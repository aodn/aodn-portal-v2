import { describe, it, expect, vi, beforeEach } from "vitest";
import { useCallback, useState } from "react";
import { MemoryRouter } from "react-router-dom";
import useEstimateSize from "@/hooks/useEstimateSize";
import { getFormatFrom, getKeyFrom } from "@/utils/DownloadConditionUtils";
import { render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { ThemeProvider, createTheme } from "@mui/material/styles";

vi.mock("@/hooks/useEstimateSize", () => ({ default: vi.fn() }));

vi.mock("@/pages/detail-page/features/download/DownloadSelect", () => ({
  default: ({ label, items, value, onSelectCallback }: any) => (
    <select
      data-testid={`select-${label.toLowerCase().replace(/\s+/g, "-")}`}
      value={value}
      onChange={(event) => onSelectCallback?.(event.target.value)}
    >
      {items?.map((item: any) => (
        <option key={item.value} value={item.value}>
          {item.label}
        </option>
      ))}
    </select>
  ),
}));

// The subsetting panel reads the page context, not needed here
vi.mock("@/pages/detail-page/features/download/DownloadSubsetting", () => ({
  default: () => <div data-testid="download-subsetting" />,
}));

vi.mock(
  "@/pages/detail-page/features/download/download-dialog/DownloadDialog",
  () => ({
    default: ({
      isOpen,
      estimatedSizeBytes,
      downloadConditions,
    }: {
      isOpen: boolean;
      estimatedSizeBytes?: number;
      downloadConditions: IDownloadCondition[];
    }) =>
      isOpen ? (
        <div
          data-testid="download-dialog"
          data-format={getFormatFrom(downloadConditions)}
          data-key={getKeyFrom(downloadConditions)}
        >
          {estimatedSizeBytes}
        </div>
      ) : null,
  })
);

import DownloadOriginalNetcdfsCard from "@/pages/detail-page/features/download/DownloadOriginalNetcdfsCard";
import {
  DateRangeCondition,
  IDownloadCondition,
  DownloadConditionType,
  FormatCondition,
  KeyCondition,
} from "@/pages/detail-page/context/DownloadDefinitions";
import { OGCCollection } from "@/app/store/OGCCollectionDefinitions";

const createCollection = (): OGCCollection => {
  const collection = Object.assign(new OGCCollection(), { id: "test-id" });
  collection.links = [
    {
      href: "http://localhost:8080/api/v1/ogc/original_netcdfs",
      rel: "file-list",
      type: "application/x-netcdf",
      title: "original_netcdfs",
    },
  ];
  return collection;
};

describe("DownloadOriginalNetcdfsCard", () => {
  const estimateSize = vi.fn();
  const cancelEstimate = vi.fn();
  const subset = new DateRangeCondition("dates", "2026-09-01", "2026-10-01");
  const Card = ({
    initial = [],
    enableOriginalFiles,
  }: {
    initial?: IDownloadCondition[];
    enableOriginalFiles?: boolean;
  }) => {
    const [conditions, setConditions] = useState<IDownloadCondition[]>([
      subset,
      ...initial,
    ]);
    const update = useCallback(
      (type: DownloadConditionType, items: IDownloadCondition[]) => {
        setConditions((prev) =>
          prev.filter((item) => item.type !== type).concat(items)
        );
        return [];
      },
      []
    );
    return (
      <MemoryRouter>
        <ThemeProvider theme={createTheme()}>
          <DownloadOriginalNetcdfsCard
            collection={createCollection()}
            enableOriginalFiles={enableOriginalFiles}
            downloadConditions={conditions}
            getAndSetDownloadConditions={update}
            removeDownloadCondition={vi.fn()}
          />
        </ThemeProvider>
      </MemoryRouter>
    );
  };

  beforeEach(() => {
    vi.mocked(useEstimateSize).mockReturnValue({
      estimateSize,
      cancelEstimate,
      estimatedSizeBytes: 1024,
      isEstimating: false,
      estimateFailed: false,
    });
  });

  it("defaults to CSV and estimates the current subset for original files", async () => {
    const user = userEvent.setup();
    render(<Card enableOriginalFiles />);
    const data = screen.getByTestId("select-data-selection");
    const format = screen.getByTestId("select-format-selection");
    expect(data).toHaveDisplayValue("List of NetCDFs");
    expect(format).toHaveDisplayValue("CSV");
    expect(estimateSize).not.toHaveBeenCalled();

    await user.selectOptions(data, "original_netcdfs");
    expect(data).toHaveDisplayValue("original_netcdfs");
    expect(format).toHaveDisplayValue("NetCDFs");
    expect(format.children).toHaveLength(1);
    expect(estimateSize).toHaveBeenCalledWith({
      uuid: "test-id",
      downloadConditions: [
        subset,
        new KeyCondition("key", "original_netcdfs"),
        new FormatCondition("format", "netcdf"),
      ],
    });
    await user.click(screen.getByTestId("download-button"));
    expect(screen.getByTestId("download-dialog")).toHaveTextContent("1024");
  });

  it("clears the file size and block when switching back to the CSV list", async () => {
    vi.mocked(useEstimateSize).mockReturnValue({
      estimateSize,
      cancelEstimate,
      estimatedSizeBytes: 180 * 1024 ** 3,
      isEstimating: false,
      estimateFailed: false,
    });
    const user = userEvent.setup();
    render(<Card enableOriginalFiles />);
    const data = screen.getByTestId("select-data-selection");
    await user.selectOptions(data, "original_netcdfs");
    expect(screen.getByTestId("download-button")).toBeDisabled();
    await user.selectOptions(data, "List of NetCDFs");
    expect(cancelEstimate).toHaveBeenCalled();
    expect(estimateSize).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("select-format-selection")).toHaveDisplayValue(
      "CSV"
    );
    await user.click(screen.getByTestId("download-button"));
    expect(screen.getByTestId("download-dialog")).toBeEmptyDOMElement();
  });
});
