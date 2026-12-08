import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { processWFSDownload } from "@/app/store/downloadApi";
import useWFSDownload, {
  DownloadProgressMessage,
  DownloadStatus,
} from "../useWFSDownload";

type AbortableDownload = Promise<unknown> & { abort: () => void };

const mockDispatch = vi.fn();

vi.mock("@/app/store/hooks", () => ({
  useAppDispatch: () => mockDispatch,
}));

const rejectedAction = (aborted: boolean, message?: string) => ({
  type: processWFSDownload.rejected.type,
  meta: { aborted },
  payload: message ? { message } : undefined,
});

const createAbortablePending = (): {
  promise: AbortableDownload;
  settle: (action: unknown) => void;
} => {
  let settle!: (action: unknown) => void;
  const promise = new Promise((resolve) => {
    settle = resolve;
  }) as AbortableDownload;
  promise.abort = () => {
    settle(rejectedAction(true));
  };
  return { promise, settle };
};

describe("useWFSDownload", () => {
  beforeEach(() => {
    mockDispatch.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("keeps the cancelled message after an aborted rejection settles", async () => {
    const { promise, settle } = createAbortablePending();
    mockDispatch.mockReturnValue(promise);
    const onCallback = vi.fn();

    const { result } = renderHook(() => useWFSDownload(onCallback));

    let downloadFinished!: Promise<void>;
    act(() => {
      downloadFinished = result.current.startDownload(
        "test-uuid",
        "test-layer",
        []
      );
    });

    await waitFor(() => {
      expect(result.current.isDownloading).toBe(true);
      expect(result.current.progressMessage).toBe(
        DownloadProgressMessage.INITIALIZING
      );
    });

    act(() => {
      result.current.cancelDownload();
    });

    expect(result.current.downloadingStatus).toBe(DownloadStatus.NOT_STARTED);
    expect(result.current.progressMessage).toBe(
      DownloadProgressMessage.CANCELED
    );
    expect(onCallback).toHaveBeenCalled();

    // Abort resolution arrives after cancelDownload already set CANCELED.
    await act(async () => {
      settle(rejectedAction(true));
      await downloadFinished;
    });

    expect(result.current.downloadingStatus).toBe(DownloadStatus.NOT_STARTED);
    expect(result.current.progressMessage).toBe(
      DownloadProgressMessage.CANCELED
    );
  });

  it("does not replace CANCELED when cancelledRef is set but meta.aborted is false", async () => {
    const { promise, settle } = createAbortablePending();
    // cancelDownload still calls abort(); override to settle as a normal reject.
    promise.abort = () => {
      settle(rejectedAction(false, "network failed"));
    };
    mockDispatch.mockReturnValue(promise);

    const { result } = renderHook(() => useWFSDownload());

    let downloadFinished!: Promise<void>;
    act(() => {
      downloadFinished = result.current.startDownload(
        "test-uuid",
        "test-layer",
        []
      );
    });
    await waitFor(() => expect(result.current.isDownloading).toBe(true));

    act(() => {
      result.current.cancelDownload();
    });

    await act(async () => {
      await downloadFinished;
    });

    expect(result.current.downloadingStatus).toBe(DownloadStatus.NOT_STARTED);
    expect(result.current.progressMessage).toBe(
      DownloadProgressMessage.CANCELED
    );
  });

  it("shows a start failure for a non-aborted rejection", async () => {
    mockDispatch.mockResolvedValue(
      rejectedAction(false, "Failed to start WFS download")
    );

    const { result } = renderHook(() => useWFSDownload());

    await act(async () => {
      await result.current.startDownload("test-uuid", "test-layer", []);
    });

    expect(result.current.downloadingStatus).toBe(DownloadStatus.ERROR);
    expect(result.current.progressMessage).toBe("Failed to start WFS download");
  });
});
