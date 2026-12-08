import { useCallback, useState, useRef } from "react";
import { useAppDispatch } from "@/app/store/hooks";
import { processWFSDownload } from "@/app/store/downloadApi";
import { IDownloadCondition } from "@/pages/detail-page/context/DownloadDefinitions";
import { consumeSSEStream } from "@/utils/SSEUtils";
import { getDownloadFileExtension } from "@/utils/DownloadFileNameUtils";

// Aligned with backend SSE event names (ogc-api SseEventName enum)
enum EventName {
  CONNECTION_ESTABLISHED = "connection-established",
  KEEP_ALIVE = "keep-alive",
  DOWNLOAD_STARTED = "download-started",
  FILE_CHUNK = "file-chunk",
  DOWNLOAD_COMPLETE = "download-complete",
  ERROR = "error",
}

// Aligned with backend WFS SSE event data
interface SSEEventData {
  data?: string;
  message?: string;
  timestamp?: number;
  chunkSize?: number;
  chunkNumber?: number;
  totalChunks?: number;
  totalBytes?: number;
  final?: boolean;
  filename?: string;
  error?: string;
  mediaType?: string;
}

// Download status from frontend use
enum DownloadProgressMessage {
  INITIALIZING = "Initializing download...",
  CONNECTING = "Connecting to WFS server...",
  WAITING_SERVER = "Waiting for WFS server response...",
  STARTING = "Starting download...",
  IN_PROGRESS = "Downloading in progress...",
  COMPLETED = "Download completed",
  ERROR = "Download error",
  FAILED = "Download failed",
  CANCELED = "Download cancelled",
}

// Download status for frontend use
enum DownloadStatus {
  NOT_STARTED = "not-started",
  WAITING_SERVER = "waiting-server",
  IN_PROGRESS = "in-progress",
  COMPLETED = "completed",
  ERROR = "error",
}

const useWFSDownload = (onCallback?: () => void) => {
  const dispatch = useAppDispatch();
  const [downloadingStatus, setDownloadingStatus] = useState<DownloadStatus>(
    DownloadStatus.NOT_STARTED
  );
  const [progressMessage, setProgressMessage] = useState<string>("");
  const [downloadedBytes, setDownloadedBytes] = useState<number>(0);
  const downloadPromiseRef = useRef<any>(null);
  const fileChunksRef = useRef<string[]>([]);
  const receivedChunksRef = useRef<Set<number>>(new Set());
  const expectedTotalChunksRef = useRef<number>(0);
  // File name chosen by the caller; wins over the one the server suggests
  const fileNameRef = useRef<string | undefined>(undefined);
  // True after cancelDownload(); rejected/abort handlers must not overwrite it.
  const cancelledRef = useRef(false);

  // Helper functions
  const generateFileName = (layerName: string, mediaType?: string) => {
    const timestamp = new Date().toISOString().slice(0, 19).replace(/:/g, "-");
    const sanitizedLayerName = layerName.replace(/[^a-z0-9]/gi, "_");
    return `${sanitizedLayerName}_${timestamp}.${getDownloadFileExtension(mediaType)}`;
  };

  const downloadFile = (blob: Blob, filename: string) => {
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  };

  // Clean up function
  const cleanupDownload = useCallback(() => {
    fileChunksRef.current = [];
    receivedChunksRef.current.clear();
    expectedTotalChunksRef.current = 0;
  }, []);

  // Cancel download function
  const cancelDownload = useCallback(() => {
    cancelledRef.current = true;
    if (downloadPromiseRef.current) {
      downloadPromiseRef.current.abort();
      downloadPromiseRef.current = null;
    }
    cleanupDownload();
    setDownloadedBytes(0);
    setDownloadingStatus(DownloadStatus.NOT_STARTED);
    setProgressMessage(DownloadProgressMessage.CANCELED);
    onCallback && onCallback();
  }, [cleanupDownload, onCallback]);

  // Process SSE data according to event type
  const processSSEData = useCallback(
    async (eventType: string, data: SSEEventData, layerName: string) => {
      switch (eventType) {
        case EventName.CONNECTION_ESTABLISHED:
          setDownloadingStatus(DownloadStatus.WAITING_SERVER);
          setProgressMessage(DownloadProgressMessage.CONNECTING);
          onCallback?.();
          break;

        case EventName.KEEP_ALIVE:
          // The keep-alive payload carries only { message, timestamp }; the
          // message reflects whether the WFS server has started streaming
          if (data.message?.includes("streaming")) {
            setDownloadingStatus(DownloadStatus.IN_PROGRESS);
          } else {
            setDownloadingStatus(DownloadStatus.WAITING_SERVER);
            setProgressMessage(DownloadProgressMessage.WAITING_SERVER);
            onCallback?.();
          }
          break;

        case EventName.DOWNLOAD_STARTED:
          setDownloadingStatus(DownloadStatus.IN_PROGRESS);
          setProgressMessage(
            data.message || DownloadProgressMessage.IN_PROGRESS
          );
          onCallback?.();
          // Reset chunk tracking on download start
          fileChunksRef.current = [];
          receivedChunksRef.current.clear();
          expectedTotalChunksRef.current = 0;
          break;

        case EventName.FILE_CHUNK:
          if (data.data && data.chunkNumber && data.chunkNumber > 0) {
            const index = data.chunkNumber - 1; // Convert to 0-based index

            // Expand array if needed to accommodate this chunk
            while (fileChunksRef.current.length < index + 1) {
              fileChunksRef.current.push("");
            }

            // Store chunk data (base64 encoded)
            fileChunksRef.current[index] = data.data;
            receivedChunksRef.current.add(data.chunkNumber);

            // Track highest chunk number seen (but prioritize server totalChunks)
            if (
              !data.totalChunks &&
              data.chunkNumber > expectedTotalChunksRef.current
            ) {
              expectedTotalChunksRef.current = data.chunkNumber;
            }

            // Update progress display
            if (data.totalBytes) {
              setDownloadedBytes(data.totalBytes);
              setProgressMessage(DownloadProgressMessage.IN_PROGRESS);
            }
          }
          break;

        case EventName.DOWNLOAD_COMPLETE:
          // Reconstruct file from base64 chunks
          try {
            // Use server-provided totalChunks first, fallback to our tracking
            const totalChunks =
              data.totalChunks || expectedTotalChunksRef.current;

            // Validate array size matches total chunks
            if (fileChunksRef.current.length !== totalChunks) {
              console.warn(
                `Array size mismatch: Got ${fileChunksRef.current.length}, expected ${totalChunks}`
              );
              // Trim any extra empty chunks at the end
              fileChunksRef.current.length = totalChunks;
            }

            // For very large files, process chunks in batches to avoid string length limits
            const batchSize = 1000; // Process 1000 chunks at a time
            const binaryChunks: Uint8Array[] = [];

            for (
              let batchStart = 0;
              batchStart < totalChunks;
              batchStart += batchSize
            ) {
              const batchEnd = Math.min(batchStart + batchSize, totalChunks);
              const batchChunks = fileChunksRef.current.slice(
                batchStart,
                batchEnd
              );

              // Join this batch of base64 strings
              const batchBase64 = batchChunks.join("");

              if (batchBase64.length > 0) {
                try {
                  // Decode this batch
                  const batchBinary = atob(batchBase64);
                  const batchBytes = new Uint8Array(batchBinary.length);
                  for (let i = 0; i < batchBinary.length; i++) {
                    batchBytes[i] = batchBinary.charCodeAt(i);
                  }
                  binaryChunks.push(batchBytes);
                } catch (batchError) {
                  console.error(
                    `Error processing batch ${batchStart}-${batchEnd}:`,
                    batchError
                  );
                }
              }
            }

            // Calculate total size and merge all binary chunks
            const totalSize = binaryChunks.reduce(
              (sum, chunk) => sum + chunk.length,
              0
            );

            const finalBytes = new Uint8Array(totalSize);
            let offset = 0;
            for (const chunk of binaryChunks) {
              finalBytes.set(chunk, offset);
              offset += chunk.length;
            }

            // Create and download file
            const blob = new Blob([finalBytes], {
              type: data.mediaType || "text/csv",
            });
            const filename =
              fileNameRef.current ||
              data.filename ||
              generateFileName(layerName, data.mediaType);
            downloadFile(blob, filename);

            setDownloadingStatus(DownloadStatus.COMPLETED);
            setProgressMessage(
              data.message || DownloadProgressMessage.COMPLETED
            );
            onCallback && onCallback();
          } catch (decodeError) {
            console.error("Error decoding file data:", decodeError);
            setDownloadingStatus(DownloadStatus.ERROR);
            setProgressMessage("Error processing downloaded data in batch");
            onCallback && onCallback();
          }
          break;
        case EventName.ERROR:
          console.error("SSE Error event:", data.error || data.message);
          setDownloadingStatus(DownloadStatus.ERROR);
          setProgressMessage(data.message || "Unknown error");
          onCallback && onCallback();
          break;
        default:
          if (data.error || data.message?.includes("Error")) {
            setDownloadingStatus(DownloadStatus.ERROR);
            setProgressMessage(
              data.message || data.error || "Unknown error occurred"
            );
            onCallback && onCallback();
          }
          break;
      }
    },
    [onCallback]
  );

  // Main download function using manual fetch + streaming
  const startDownload = useCallback(
    async (
      uuid: string,
      layerName: string,
      downloadConditions: IDownloadCondition[],
      fileName?: string
    ) => {
      // Clean up any existing download
      cancelledRef.current = false;
      cleanupDownload();
      fileNameRef.current = fileName;

      if (!layerName || !uuid) {
        setDownloadingStatus(DownloadStatus.ERROR);
        setProgressMessage("Missing required parameters");
        onCallback && onCallback();
        return;
      }

      // Initialize download state
      setDownloadedBytes(0);
      setDownloadingStatus(DownloadStatus.WAITING_SERVER);
      setProgressMessage(DownloadProgressMessage.INITIALIZING);
      onCallback && onCallback();

      try {
        const downloadPromise = dispatch(
          processWFSDownload({
            uuid,
            layerName,
            downloadConditions,
          })
        );

        // Store the promise so we can abort it later
        downloadPromiseRef.current = downloadPromise;

        const resultAction = await downloadPromise;

        if (processWFSDownload.rejected.match(resultAction)) {
          // cancelDownload already set CANCELED; do not replace with a start error.
          if (cancelledRef.current || resultAction.meta.aborted) {
            return;
          }
          setDownloadingStatus(DownloadStatus.ERROR);
          setProgressMessage(
            resultAction.payload?.message || "Failed to start WFS download"
          );
          onCallback && onCallback();
          return;
        }

        const responseStream = resultAction.payload.data as ReadableStream;

        if (!responseStream) {
          console.error("Response stream is null");
          setDownloadingStatus(DownloadStatus.ERROR);
          setProgressMessage("Response stream is null");
          onCallback && onCallback();
          cleanupDownload();
          return;
        }

        let downloadCompleted = false;

        await consumeSSEStream(responseStream, async (eventType, data) => {
          await processSSEData(eventType, data as SSEEventData, layerName);
          if (eventType === EventName.DOWNLOAD_COMPLETE) {
            downloadCompleted = true;
          }
        });

        // Only show error if we haven't successfully completed the download
        if (!downloadCompleted && !cancelledRef.current) {
          setDownloadingStatus(DownloadStatus.ERROR);
          setProgressMessage(
            "Download incomplete - connection closed unexpectedly"
          );
          onCallback && onCallback();
        }

        // Clean up immediately after processing
        cleanupDownload();
      } catch (error) {
        setDownloadedBytes(0);
        cleanupDownload();
      }
    },
    [cleanupDownload, onCallback, processSSEData, dispatch]
  );

  return {
    downloadingStatus,
    downloadedBytes,
    progressMessage,
    startDownload,
    cancelDownload,
    isDownloading:
      downloadingStatus === DownloadStatus.IN_PROGRESS ||
      downloadingStatus === DownloadStatus.WAITING_SERVER,
  };
};

export default useWFSDownload;
export { DownloadProgressMessage, DownloadStatus };
