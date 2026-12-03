import { describe, expect, it } from "vitest";
import { dataAccessParams } from "../dataAccessEvent";
import { ILink, OGCCollection } from "@/app/store/OGCCollectionDefinitions";

const link = {
  href: "https://example.com/data",
  rel: "data",
  type: "text/html",
  title: "Data_Link",
} as ILink;

describe("dataAccessParams", () => {
  it("adds the dataset uuid, title and organisation", () => {
    const collection = {
      id: "2223b7f2-4bac-4ff1-9b1e-aae9ac58deef",
      title: "Test dataset",
      properties: { dataset_group: ["imos", "aims"] },
    } as unknown as OGCCollection;

    expect(dataAccessParams(link, collection)).toMatchObject({
      title: "Data_Link",
      data_access_dataset_id: "2223b7f2-4bac-4ff1-9b1e-aae9ac58deef",
      data_access_dataset_title: "Test dataset",
      data_access_dataset_group: "imos,aims",
    });
  });

  it.each([undefined, {} as OGCCollection])(
    "leaves the dataset fields empty for collection %o",
    (collection) => {
      const params = dataAccessParams(link, collection);
      expect(params.data_access_dataset_id).toBeUndefined();
      expect(params.data_access_dataset_title).toBeUndefined();
      expect(params.data_access_dataset_group).toBeUndefined();
    }
  );
});
