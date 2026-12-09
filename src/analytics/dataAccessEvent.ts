import {
  getSubgroup,
  ILink,
  OGCCollection,
} from "@/app/store/OGCCollectionDefinitions";

// ================== UTILITY FUNCTIONS ==================
// Link params plus the dataset the link belongs to, so reports can group by dataset
export function dataAccessParams(
  link: ILink,
  collection?: OGCCollection
): Gtag.CustomParams {
  return {
    title: link.title,
    href: link.href,
    type: link.type,
    rel: link.rel,
    subgroup: getSubgroup(link),
    ai_group: link["ai:group"],
    data_access_dataset_id: collection?.id,
    data_access_dataset_title: collection?.title,
    // The dataset_group field is the organisation, e.g. "imos,aims"
    data_access_dataset_group: collection?.properties?.dataset_group?.join(","),
  };
}
