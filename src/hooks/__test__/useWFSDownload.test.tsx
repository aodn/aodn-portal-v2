import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { ReactNode } from "react";
import { Provider } from "react-redux";
import store from "@/app/store/store";
import { ogcAxiosWithRetry } from "@/app/store/ogcClient";
import useWFSDownload, { DownloadStatus } from "@/hooks/useWFSDownload";

const wrapper = ({ children }: { children: ReactNode }) => (
  <Provider store={store}>{children}</Provider>
);

// One SSE event, as ogcapi sends it
const sseEvent = (name: string, data: object) =>
  `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;

// Answer the WFS download with these events, then close the stream.
// MSW can't serve a fetch stream in jsdom, so the post is stubbed, the same
// way as in searchReducer.async.test.ts.
const answerDownloadWith = (...events: string[]) => {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      events.forEach((event) => controller.enqueue(encoder.encode(event)));
      controller.close();
    },
  });
  vi.spyOn(ogcAxiosWithRetry, "post").mockResolvedValue({ data: stream });
};

const CONNECTED = sseEvent("connection-established", {
  message: "Starting WFS download",
});

describe("useWFSDownload", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps the server's error message after the stream closes", async () => {
    const message =
      "The time filter can't be applied to this download because of a data issue.";
    answerDownloadWith(CONNECTED, sseEvent("error", { message }));

    const { result } = renderHook(() => useWFSDownload(), { wrapper });
    await act(() => result.current.startDownload("uuid", "layer", []));

    expect(result.current.downloadingStatus).toBe(DownloadStatus.ERROR);
    expect(result.current.progressMessage).toBe(message);
  });

  it("shows the general error when the stream closes with no result", async () => {
    answerDownloadWith(CONNECTED);

    const { result } = renderHook(() => useWFSDownload(), { wrapper });
    await act(() => result.current.startDownload("uuid", "layer", []));

    expect(result.current.downloadingStatus).toBe(DownloadStatus.ERROR);
    expect(result.current.progressMessage).toBe(
      "Download incomplete - connection closed unexpectedly"
    );
  });
});
