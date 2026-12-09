import { describe, expect, it } from "vitest";
import { DatasetStatus } from "@/app/store/datasetEnums";
import { toDatasetStatus } from "@/utils/DatasetStatusUtils";

describe("toDatasetStatus", () => {
  it.each([
    ["onGoing", DatasetStatus.ONGOING],
    [" ONGOING ", DatasetStatus.ONGOING],
    ["onGoing | historicalArchive", DatasetStatus.ONGOING],
    ["completed", DatasetStatus.COMPLETED],
    ["Complete", DatasetStatus.COMPLETED],
  ])("maps %j to %s", (raw, expected) => {
    expect(toDatasetStatus(raw)).toBe(expected);
  });

  it.each([undefined, "", "  ", "planned", "historicalArchive"])(
    "returns undefined for %j",
    (raw) => {
      expect(toDatasetStatus(raw)).toBeUndefined();
    }
  );
});
