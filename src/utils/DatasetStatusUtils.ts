import { DatasetStatus } from "@/app/store/datasetEnums";

// Lowercased status values accepted for each status, as the records use several
// spellings for the same status and may combine codes into one string
const STATUS_VALUES: Record<DatasetStatus, string[]> = {
  [DatasetStatus.ONGOING]: ["ongoing", "ongoing | historicalarchive"],
  [DatasetStatus.COMPLETED]: ["completed", "complete"],
};

// The record's `status` property is the metadata progress code
// (mri:status/mcc:MD_ProgressCode), indexed by es-indexer. Returns undefined
// when the record has no status or one that is neither ongoing nor completed.
export const toDatasetStatus = (
  status: string | undefined
): DatasetStatus | undefined => {
  const value = status?.toLowerCase().trim();
  if (!value) return undefined;
  return (Object.keys(STATUS_VALUES) as DatasetStatus[]).find((key) =>
    STATUS_VALUES[key].includes(value)
  );
};
