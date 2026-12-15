import { FC, useCallback, useEffect, useState } from "react";
import { Stack } from "@mui/material";
import DownloadDialog from "./download-dialog/DownloadDialog";
import {
  DownloadCondition,
  DownloadConditionType,
  FormatCondition,
  KeyCondition,
} from "@/pages/detail-page/context/DownloadDefinitions";
import { OGCCollection } from "@/app/store/OGCCollectionDefinitions";
import { processCoEstimateSize } from "@/app/store/downloadApi";
import useEstimateSize from "@/hooks/useEstimateSize";
import { getFormatFrom, getKeyFrom } from "@/utils/DownloadConditionUtils";
import {
  DOWNLOAD_FORMAT,
  DownloadFileType,
} from "@/pages/detail-page/features/download/constants";
import DownloadSizeWarning, {
  isDownloadBlocked,
} from "@/pages/detail-page/features/download/DownloadSizeWarning";
import DownloadButton from "@/components/common/buttons/DownloadButton";
import DownloadSubsetting from "./DownloadSubsetting";
import DownloadSelect from "./DownloadSelect";
import DownloadSourceChip from "./DownloadSourceChip";

// Keep the CSV list available while direct file downloads are disabled.
const ENABLE_ORIGINAL_NETCDF_FILES = false;

const getEstimatedBytes = (data: { estimated_output_bytes?: number }) =>
  data.estimated_output_bytes;

interface DownloadOriginalNetcdfsCardProps extends DownloadCondition {
  collection: OGCCollection;
  enableOriginalFiles?: boolean;
  isImosOnly?: boolean;
  isIntegrated?: boolean;
}

const DownloadOriginalNetcdfsCard: FC<DownloadOriginalNetcdfsCardProps> = ({
  collection,
  enableOriginalFiles = ENABLE_ORIGINAL_NETCDF_FILES,
  downloadConditions,
  getAndSetDownloadConditions,
  removeDownloadCondition,
  isImosOnly,
  isIntegrated,
}) => {
  const [downloadDialogOpen, setDownloadDialogOpen] = useState<boolean>(false);

  // Both outputs use the link title as the API key. Only the format changes.
  const title = collection.getOriginalNetcdfsLink()?.title;
  const fileOption = enableOriginalFiles ? title : undefined;
  const dataSelectOptions: { label: string; value: string }[] = title
    ? [{ label: "List of NetCDFs", value: DownloadFileType.CSV }]
    : [];
  if (fileOption) {
    dataSelectOptions.push({ label: fileOption, value: fileOption });
  }
  const key = getKeyFrom(downloadConditions);
  const format = getFormatFrom(downloadConditions);
  const originals =
    !!fileOption && key === fileOption && format === DownloadFileType.NETCDF;
  const selectedFormat = originals
    ? DownloadFileType.NETCDF
    : DownloadFileType.CSV;
  const formatOptions = DOWNLOAD_FORMAT.filter(
    (item) => item.value === selectedFormat
  );

  const selectFormat = useCallback(
    (value: string) => {
      getAndSetDownloadConditions(DownloadConditionType.FORMAT, [
        new FormatCondition("format", value),
      ]);
    },
    [getAndSetDownloadConditions]
  );

  useEffect(() => {
    if (!title) return;
    if (key !== title) {
      getAndSetDownloadConditions(DownloadConditionType.KEY, [
        new KeyCondition("key", title),
      ]);
    }
    if (format !== selectedFormat) selectFormat(selectedFormat);
  }, [
    title,
    key,
    format,
    selectedFormat,
    selectFormat,
    getAndSetDownloadConditions,
  ]);

  const { estimateSize, cancelEstimate, ...estimate } = useEstimateSize(
    processCoEstimateSize,
    getEstimatedBytes
  );
  useEffect(() => {
    if (!originals || !collection.id) return;
    estimateSize({ uuid: collection.id, downloadConditions });
    return cancelEstimate;
  }, [
    originals,
    collection.id,
    downloadConditions,
    estimateSize,
    cancelEstimate,
  ]);

  // A previous file estimate must never block or accompany the CSV list.
  const estimateState = originals ? estimate : {};

  const onDownload = useCallback(() => {
    setDownloadDialogOpen(true);
  }, []);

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
          items={dataSelectOptions}
          value={originals ? title : DownloadFileType.CSV}
          onSelectCallback={(value) =>
            selectFormat(
              value === fileOption
                ? DownloadFileType.NETCDF
                : DownloadFileType.CSV
            )
          }
        />
        <DownloadSelect
          label="Format Selection"
          items={formatOptions}
          value={selectedFormat}
        />
        <DownloadButton
          onDownload={onDownload}
          {...estimateState}
          disabled={isDownloadBlocked(estimateState)}
        />
        <DownloadSizeWarning {...estimateState} />
      </Stack>
      <DownloadSubsetting
        downloadConditions={downloadConditions}
        getAndSetDownloadConditions={getAndSetDownloadConditions}
        removeDownloadCondition={removeDownloadCondition}
        isExternal={!isImosOnly && !isIntegrated}
        isIntegrated={isIntegrated}
      />
      <DownloadDialog
        isOpen={downloadDialogOpen}
        estimatedSizeBytes={originals ? estimate.estimatedSizeBytes : undefined}
        setIsOpen={setDownloadDialogOpen}
        downloadConditions={downloadConditions}
        getAndSetDownloadConditions={getAndSetDownloadConditions}
        removeDownloadCondition={removeDownloadCondition}
      />
    </Stack>
  );
};

export default DownloadOriginalNetcdfsCard;
