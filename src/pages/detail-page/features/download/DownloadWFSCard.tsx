import { FC, useCallback, useContext, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Grid,
  LinearProgress,
  Link,
  Snackbar,
  Stack,
  Typography,
} from "@mui/material";
import { borderRadius } from "@/styles/constants";
import { portalTheme } from "@/styles";
import useWFSDownload, { DownloadStatus } from "@/hooks/useWFSDownload";
import useEstimateSize from "@/hooks/useEstimateSize";
import {
  DownloadCondition,
  DownloadConditionType,
  FormatCondition,
} from "@/pages/detail-page/context/DownloadDefinitions";
import InfoMessage from "./InfoMessage";
import DownloadButton from "@/components/common/buttons/DownloadButton";
import DownloadSubsetting from "./DownloadSubsetting";
import DownloadSelect from "./DownloadSelect";
import DownloadSizeWarning, { isDownloadBlocked } from "./DownloadSizeWarning";
import { trackCustomEvent } from "@/analytics/customEventTracker";
import { AnalyticsEvent } from "@/analytics/analyticsEvents";
import {
  DownloadLayersResponse,
  MapFeatureRequest,
} from "@/app/store/GeoserverDefinitions";
import { useAppDispatch } from "@/app/store/hooks";
import { SelectItem } from "@/components/common/dropdown/CommonSelect";
import {
  fetchGeoServerDownloadLayers,
  isOkOrUnauthorizedOrNotFound,
  WithApiOptions,
} from "@/app/store/searchReducer";
import { processWFSEstimateSize } from "@/app/store/downloadApi";
import AdminScreenContext from "@/components/admin/AdminScreenContext";
import { sortDatasetOptions } from "@/utils/DatasetOptionUtils";
import { formatBytes } from "@/utils/Helpers";
import { buildDownloadFileName } from "@/utils/DownloadFileNameUtils";
import DownloadSourceChip from "./DownloadSourceChip";
import { imosInfoDefault } from "@/components/common/constants";

const SUPPORT_EMAIL = imosInfoDefault.EMAIL.RECIPIENT;

// Currently only CSV is supported for WFS downloading
// TODO:the format options will be fetched from the backend in the future
const formatOptions = [
  { label: "CSV", value: "text/csv" },
  { label: "Shape-Zip", value: "shape-zip" },
];

interface DownloadWFSCardProps extends DownloadCondition {
  uuid?: string;
  collectionTitle?: string;
  onWFSAvailabilityChange?: (isWFSAvailable: boolean) => void;
  isImosOnly?: boolean;
  isIntegrated?: boolean;
}

const formWfsDataOptions = (
  layers: DownloadLayersResponse[] | undefined
): SelectItem[] =>
  sortDatasetOptions(
    (layers ?? []).map((layer) => ({
      value: layer.name,
      label: layer.title,
    }))
  );

// A collection with more than one layer must carry the selected layer in the
// file name, otherwise downloading a second layer overwrites the first. The
// layer title is the human readable choice, but GeoServer does not guarantee
// one is present or unique, so fall back to the layer name (which is) when it
// would not tell two downloads apart.
const resolveDatasetTitle = (
  options: SelectItem[],
  selectedValue: string
): string | undefined => {
  if (options.length <= 1) return undefined;

  const label = options
    .find((option) => option.value === selectedValue)
    ?.label?.trim();
  const isLabelUnique =
    !!label &&
    options.filter((option) => option.label?.trim() === label).length === 1;

  // The workspace separator in a layer name is not file name safe
  return isLabelUnique ? label : selectedValue.replace(/:/g, "_");
};

const DownloadWFSCard: FC<DownloadWFSCardProps> = ({
  uuid,
  collectionTitle,
  downloadConditions,
  getAndSetDownloadConditions,
  removeDownloadCondition,
  onWFSAvailabilityChange,
  isImosOnly,
  isIntegrated,
}) => {
  const [snackbarOpen, setSnackbarOpen] = useState<boolean>(false);
  const {
    downloadingStatus,
    downloadedBytes,
    progressMessage,
    startDownload,
    cancelDownload,
    isDownloading,
  } = useWFSDownload(() => setSnackbarOpen(true));
  const {
    isEstimating,
    estimateSize,
    cancelEstimate,
    estimatedSizeBytes,
    estimateFailed,
  } = useEstimateSize(processWFSEstimateSize);

  const estimateState = {
    isEstimating,
    estimatedSizeBytes,
    estimateFailed,
  };

  const downloadBlocked = isDownloadBlocked(estimateState);
  const isDownloadError = downloadingStatus === DownloadStatus.ERROR;
  const dispatch = useAppDispatch();
  const { enableGeoServerWhiteList } = useContext(AdminScreenContext);
  const [dataSelectOptions, setDataSelectOptions] = useState<SelectItem[]>([]);
  const [selectedDataItem, setSelectedDataItem] = useState<string | undefined>(
    undefined
  );
  const [selectedFormat, setSelectedFormat] = useState<string>(
    formatOptions[0].value
  );

  const handleSelectFormat = useCallback(
    (value: string) => {
      setSelectedFormat(value);
      getAndSetDownloadConditions(DownloadConditionType.FORMAT, [
        new FormatCondition("format", value),
      ]);
    },
    [getAndSetDownloadConditions]
  );

  const handleSelectDataItem = useCallback((value: string) => {
    setSelectedDataItem(value);
  }, []);

  const handleDownload = useCallback(async () => {
    if (!selectedDataItem || !uuid) return;

    // WFS download tracking
    trackCustomEvent(AnalyticsEvent.DOWNLOAD_WFS_DATA, {
      wfs_download_uuid: uuid,
      wfs_download_data_selection: selectedDataItem,
      wfs_download_format: selectedFormat,
    });

    // The collection name alone identifies the file when there is only one
    // layer to download; otherwise the selected layer is appended
    const datasetTitle = resolveDatasetTitle(
      dataSelectOptions,
      selectedDataItem
    );

    const fileName = buildDownloadFileName({
      collectionTitle,
      datasetTitle,
      format: selectedFormat,
    });

    await startDownload(uuid, selectedDataItem, downloadConditions, fileName);
  }, [
    selectedDataItem,
    selectedFormat,
    uuid,
    dataSelectOptions,
    collectionTitle,
    startDownload,
    downloadConditions,
  ]);

  const handleCancelDownload = useCallback(() => {
    cancelDownload();
  }, [cancelDownload]);

  useEffect(() => {
    // set default format
    getAndSetDownloadConditions(DownloadConditionType.FORMAT, [
      new FormatCondition("format", formatOptions[0].value),
    ]);
  }, [getAndSetDownloadConditions]);

  // Re-estimate whenever the selected data item or download conditions (subsetting) change
  useEffect(() => {
    if (!selectedDataItem || !uuid) return;
    estimateSize({ uuid, layerName: selectedDataItem, downloadConditions });
    return () => cancelEstimate();
  }, [
    selectedDataItem,
    downloadConditions,
    uuid,
    estimateSize,
    cancelEstimate,
  ]);

  useEffect(() => {
    if (!uuid) return;

    const wfsLayersRequest: WithApiOptions<MapFeatureRequest> = {
      uuid,
      enableGeoServerWhiteList: enableGeoServerWhiteList,
      // 401 (not on the allow list) and 404 (no layer) are normal answers
      validateStatus: isOkOrUnauthorizedOrNotFound,
    };

    let isCancelled = false;
    const check = dispatch(fetchGeoServerDownloadLayers(wfsLayersRequest));
    check
      .unwrap()
      .then((layers: DownloadLayersResponse[]) => {
        if (isCancelled) return;
        // If there are layers available for download, we consider WFS download is available
        // We display all fetched wfs layers in the dropdown for user to select
        if (layers && layers.length > 0) {
          const wfsDataOptions = formWfsDataOptions(layers);
          if (wfsDataOptions && wfsDataOptions.length > 0) {
            setDataSelectOptions(wfsDataOptions);
            setSelectedDataItem(wfsDataOptions[0].value);
          }
          onWFSAvailabilityChange?.(true);
        } else {
          onWFSAvailabilityChange?.(false);
        }
      })
      .catch(() => {
        // The check failed (e.g. GeoServer down), we consider WFS download is not available
        if (!isCancelled) onWFSAvailabilityChange?.(false);
      });
    return () => {
      isCancelled = true;
      check.abort();
    };
  }, [dispatch, enableGeoServerWhiteList, onWFSAvailabilityChange, uuid]);

  const renderProgressMessage = useCallback(
    (dataSize: string, progressMessage: string) => {
      return (
        <Stack spacing={1}>
          <LinearProgress
            variant="indeterminate"
            sx={{
              height: 8,
              borderRadius: borderRadius.small,
              backgroundColor: portalTheme.palette.grey[300],
              "& .MuiLinearProgress-bar": {
                backgroundColor: portalTheme.palette.primary.main,
              },
            }}
          />
          <Grid container>
            {downloadedBytes > 0 ? (
              <>
                <Grid size={6}>
                  <Typography
                    textAlign="right"
                    sx={{ ...portalTheme.typography.body3Small }}
                  >
                    Downloaded:
                  </Typography>
                </Grid>
                <Grid size={6}>
                  <Typography
                    width="60%"
                    textAlign="left"
                    sx={{ ...portalTheme.typography.body3Small }}
                  >
                    {dataSize}
                  </Typography>
                </Grid>
              </>
            ) : (
              <Grid size={12}>
                <Typography
                  variant="body2"
                  color="textSecondary"
                  textAlign="left"
                >
                  {progressMessage || "Preparing download..."}
                </Typography>
              </Grid>
            )}
          </Grid>
          <InfoMessage
            infoText="Please don't leave the page while the download is processing"
            iconColor={portalTheme.palette.warning.main}
          />
        </Stack>
      );
    },
    [downloadedBytes]
  );

  return (
    <Stack>
      <Stack sx={{ p: "16px" }} spacing={2}>
        <DownloadSelect
          label="Data Selection"
          labelAdornment={
            <DownloadSourceChip
              isImosOnly={isImosOnly}
              isIntegrated={isIntegrated}
            />
          }
          disabled={isDownloading}
          items={dataSelectOptions}
          value={selectedDataItem}
          onSelectCallback={handleSelectDataItem}
        />
        <DownloadSelect
          label="Format Selection"
          disabled={isDownloading}
          items={formatOptions}
          value={selectedFormat}
          onSelectCallback={handleSelectFormat}
        />
        <DownloadButton
          onDownload={handleDownload}
          isDownloading={isDownloading}
          isEstimating={isEstimating}
          estimatedSizeBytes={estimatedSizeBytes}
          estimateFailed={estimateFailed}
          disabled={downloadBlocked}
          handleCancelDownload={handleCancelDownload}
        />
        {!isDownloading && (
          <DownloadSizeWarning
            isEstimating={isEstimating}
            estimatedSizeBytes={estimatedSizeBytes}
            estimateFailed={estimateFailed}
          />
        )}
        {isDownloading &&
          renderProgressMessage(formatBytes(downloadedBytes), progressMessage)}
      </Stack>
      <DownloadSubsetting
        downloadConditions={downloadConditions}
        getAndSetDownloadConditions={getAndSetDownloadConditions}
        removeDownloadCondition={removeDownloadCondition}
        hideInfoMessage={isDownloading}
        disable={isDownloading}
        isExternal={!isImosOnly && !isIntegrated}
        isIntegrated={isIntegrated}
        sx={{ px: "16px" }}
      />
      <Snackbar
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
        open={snackbarOpen}
        // An error stays until closed, so the user can click the email
        autoHideDuration={isDownloadError ? null : 5000}
        onClose={(_, reason) => {
          // Only close on timeout or explicit close, not on clickaway
          // This prevents the snackbar from closing when user clicks cancelDownload button
          if (reason !== "clickaway") {
            setSnackbarOpen(false);
          }
        }}
      >
        <Alert
          onClose={() => setSnackbarOpen(false)}
          severity={
            isDownloadError
              ? "error"
              : downloadingStatus === DownloadStatus.COMPLETED
                ? "success"
                : "info"
          }
          variant="filled"
          sx={{ width: "100%" }}
          data-testid="download-status-alert"
        >
          {progressMessage || downloadingStatus}
          {isDownloadError && (
            <Box component="span" sx={{ display: "block" }}>
              Please contact{" "}
              <Link
                href={`mailto:${SUPPORT_EMAIL}`}
                color="inherit"
                underline="always"
                data-testid="download-support-email-link"
              >
                {SUPPORT_EMAIL}
              </Link>
              .
            </Box>
          )}
        </Alert>
      </Snackbar>
    </Stack>
  );
};

export default DownloadWFSCard;
