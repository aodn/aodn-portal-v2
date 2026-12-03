import { describe, it, expect, vi } from "vitest";
import {
  getSubgroup,
  OGCCollection,
  OPTIMIZED_PYTHON_NOTEBOOK_LINK_TITLE,
  RelationType,
  Spatial,
} from "../OGCCollectionDefinitions"; // Adjust the import path as needed
import { DownloadServiceType } from "../datasetEnums";

// Mock the imported icons and default thumbnail
vi.mock("@/assets/images/default-thumbnail.webp", () => ({
  default: "mocked-default-thumbnail.webp",
}));
vi.mock("@/components/assets/icons/wms.png", () => "mocked-wms-icon.png");
vi.mock("@/components/assets/icons/wfs.png", () => "mocked-wfs-icon.png");
vi.mock("@/components/assets/icons/link.png", () => "mocked-link-icon.png");

describe("OGCCollection", () => {
  describe("findThumbnail", () => {
    it("should return the href of the thumbnail when a valid preview link with type 'image' exists", () => {
      const collection = new OGCCollection();
      collection.links = [
        {
          rel: RelationType.PREVIEW,
          href: "http://example.com/thumbnail.jpg",
          type: "image",
          title: "Thumbnail",
          getIcon: () => "mocked-link-icon.png",
        },
      ];

      const result = collection.findThumbnail();
      expect(result).toBe("http://example.com/thumbnail.jpg");
    });

    it("should return the default thumbnail when no preview link exists", () => {
      const collection = new OGCCollection();
      collection.links = [];

      const result = collection.findThumbnail();
      expect(result).toBe("mocked-default-thumbnail.webp");
    });

    it("should return the default thumbnail when preview link exists but href is empty", () => {
      const collection = new OGCCollection();
      collection.links = [
        {
          rel: RelationType.PREVIEW,
          href: "",
          type: "image",
          title: "Empty Thumbnail",
          getIcon: () => "mocked-link-icon.png",
        },
      ];

      const result = collection.findThumbnail();
      expect(result).toBe("mocked-default-thumbnail.webp");
    });

    it("should return the default thumbnail when no link matches type 'image' and rel 'preview'", () => {
      const collection = new OGCCollection();
      collection.links = [
        {
          rel: RelationType.WMS,
          href: "http://example.com/wms",
          type: "application/xml",
          title: "WMS Link",
          "ai:group": "Data Access > wms",
          getIcon: () => "mocked-wms-icon.png",
        },
      ];

      const result = collection.findThumbnail();
      expect(result).toBe("mocked-default-thumbnail.webp");
    });

    it("should return a static map url when no preview link exists but bbox does", () => {
      vi.stubEnv("VITE_MAPBOX_ACCESS_TOKEN", "test-token");
      const collection = new OGCCollection();
      collection.links = [];
      const spatial = new Spatial(collection);
      spatial.bbox = [[110, -45, 155, -10]];
      collection.extentInt = spatial;

      const result = collection.findThumbnail();
      expect(result).toBe(
        "https://api.mapbox.com/styles/v1/mapbox/satellite-streets-v12/static/[110,-45,155,-10]/312x130@2x?padding=20&access_token=test-token"
      );
      vi.unstubAllEnvs();
    });

    it("should return a center-zoom static map url for a point bbox", () => {
      vi.stubEnv("VITE_MAPBOX_ACCESS_TOKEN", "test-token");
      const collection = new OGCCollection();
      collection.links = [];
      const spatial = new Spatial(collection);
      spatial.bbox = [[147.3, -43.1, 147.3, -43.1]];
      collection.extentInt = spatial;

      const result = collection.findThumbnail();
      expect(result).toBe(
        "https://api.mapbox.com/styles/v1/mapbox/satellite-streets-v12/static/147.3,-43.1,3/312x130@2x?access_token=test-token"
      );
      vi.unstubAllEnvs();
    });

    it("should clamp latitudes beyond web mercator limits", () => {
      vi.stubEnv("VITE_MAPBOX_ACCESS_TOKEN", "test-token");
      const collection = new OGCCollection();
      collection.links = [];
      const spatial = new Spatial(collection);
      spatial.bbox = [[-180, -90, 180, 90]];
      collection.extentInt = spatial;

      const result = collection.findThumbnail();
      expect(result).toBe(
        "https://api.mapbox.com/styles/v1/mapbox/satellite-streets-v12/static/[-180,-85,180,85]/312x130@2x?padding=20&access_token=test-token"
      );
      vi.unstubAllEnvs();
    });

    it("should return the default thumbnail for a bbox crossing the antimeridian", () => {
      vi.stubEnv("VITE_MAPBOX_ACCESS_TOKEN", "test-token");
      const collection = new OGCCollection();
      collection.links = [];
      const spatial = new Spatial(collection);
      spatial.bbox = [[170, -45, -170, -10]];
      collection.extentInt = spatial;

      const result = collection.findThumbnail();
      expect(result).toBe("mocked-default-thumbnail.webp");
      vi.unstubAllEnvs();
    });

    it("should overlay the individual extents as geojson when present", () => {
      vi.stubEnv("VITE_MAPBOX_ACCESS_TOKEN", "test-token");
      const collection = new OGCCollection();
      collection.links = [];
      const spatial = new Spatial(collection);
      // Overall bbox, one box extent and one point extent
      spatial.bbox = [
        [110, -45, 155, -10],
        [147, -20, 148, -19],
        [151.5, -24.5, 151.5, -24.5],
      ];
      collection.extentInt = spatial;

      const result = collection.findThumbnail();
      const match = result.match(
        /^https:\/\/api\.mapbox\.com\/styles\/v1\/mapbox\/satellite-streets-v12\/static\/geojson\((.+)\)\/auto\/312x130@2x\?padding=20&access_token=test-token$/
      );
      expect(match).not.toBeNull();
      expect(decodeURIComponent(match![1])).toBe(
        '{"type":"FeatureCollection","features":[' +
          '{"type":"Feature","properties":{"stroke":"#FFDF6C","stroke-width":1,"fill":"#ffffff","fill-opacity":0.4},' +
          '"geometry":{"type":"Polygon","coordinates":[[[147,-20],[148,-20],[148,-19],[147,-19],[147,-20]]]}},' +
          '{"type":"Feature","properties":{"marker-size":"small","marker-color":"#3B6E8F"},' +
          '"geometry":{"type":"Point","coordinates":[151.5,-24.5]}}]}'
      );
      vi.unstubAllEnvs();
    });

    it("should fall back to the overall bbox when the extent spans most of the world", () => {
      vi.stubEnv("VITE_MAPBOX_ACCESS_TOKEN", "test-token");
      const collection = new OGCCollection();
      collection.links = [];
      const spatial = new Spatial(collection);
      spatial.bbox = [
        [-180, -90, 180, 90],
        [10, -20, 20, -10],
      ];
      collection.extentInt = spatial;

      const result = collection.findThumbnail();
      expect(result).toBe(
        "https://api.mapbox.com/styles/v1/mapbox/satellite-streets-v12/static/[-180,-85,180,85]/312x130@2x?padding=20&access_token=test-token"
      );
      vi.unstubAllEnvs();
    });

    it("should fall back to the overall bbox when the overlay url gets too long", () => {
      vi.stubEnv("VITE_MAPBOX_ACCESS_TOKEN", "test-token");
      const collection = new OGCCollection();
      collection.links = [];
      const spatial = new Spatial(collection);
      const manyExtents = Array.from({ length: 300 }, (_, i) => [
        (i % 40) + 110,
        -45,
        (i % 40) + 111,
        -44,
      ]);
      spatial.bbox = [[110, -45, 155, -10], ...manyExtents];
      collection.extentInt = spatial;

      const result = collection.findThumbnail();
      expect(result).toBe(
        "https://api.mapbox.com/styles/v1/mapbox/satellite-streets-v12/static/[110,-45,155,-10]/312x130@2x?padding=20&access_token=test-token"
      );
      vi.unstubAllEnvs();
    });
  });

  describe("findIcon", () => {
    it("should return the href of the icon when a valid icon link with type 'image/png' exists", () => {
      const collection = new OGCCollection();
      collection.links = [
        {
          rel: RelationType.ICON,
          href: "http://example.com/icon.png",
          type: "image/png",
          title: "Icon",
          getIcon: () => "mocked-link-icon.png",
        },
      ];

      const result = collection.findIcon();
      expect(result).toBe("http://example.com/icon.png");
    });

    it("should return undefined when no icon link exists", () => {
      const collection = new OGCCollection();
      collection.links = [];

      const result = collection.findIcon();
      expect(result).toBeUndefined();
    });

    it("should return undefined when no link matches type 'image/png' and rel 'icon'", () => {
      const collection = new OGCCollection();
      collection.links = [
        {
          rel: RelationType.WMS,
          href: "http://example.com/wms",
          type: "application/xml",
          title: "WMS Link",
          "ai:group": "Data Access > wms",
          getIcon: () => "mocked-wms-icon.png",
        },
      ];

      const result = collection.findIcon();
      expect(result).toBeUndefined();
    });

    it("should return the href of the first matching icon link when multiple icon links exist", () => {
      const collection = new OGCCollection();
      collection.links = [
        {
          rel: RelationType.ICON,
          href: "http://example.com/icon1.png",
          type: "image/png",
          title: "Icon 1",
          getIcon: () => "mocked-link-icon.png",
        },
        {
          rel: RelationType.ICON,
          href: "http://example.com/icon2.png",
          type: "image/png",
          title: "Icon 2",
          getIcon: () => "mocked-link-icon.png",
        },
      ];

      const result = collection.findIcon();
      expect(result).toBe("http://example.com/icon1.png");
    });

    it("should filter links by AI group correctly", () => {
      const collection = new OGCCollection();
      collection.links = [
        {
          rel: "related",
          href: "http://example.com/data",
          type: "text/html",
          title: "Data Link",
          "ai:group": "Data Access",
          "ai:role": ["download"],
          getIcon: () => "mocked-link-icon.png",
        },
        {
          rel: "related",
          href: "http://example.com/doc",
          type: "text/html",
          title: "Document Link",
          "ai:group": "Document",
          getIcon: () => "mocked-link-icon.png",
        },
        {
          rel: "related",
          href: "http://example.com/other",
          type: "text/html",
          title: "Other Link",
          getIcon: () => "mocked-link-icon.png",
        },
      ];

      const dataAccessLinks = collection.getDataAccessLinks();
      const documentLinks = collection.getDocumentLinks();
      const otherLinks = collection.getOtherLinks();
      const downloadLinks = collection.getDownloadLinks();

      expect(dataAccessLinks).toHaveLength(1);
      expect(dataAccessLinks?.[0].title).toBe("Data Link");
      expect(documentLinks).toHaveLength(1);
      expect(documentLinks?.[0].title).toBe("Document Link");
      expect(otherLinks).toBeUndefined();
      expect(downloadLinks).toHaveLength(1);
      expect(downloadLinks?.[0].title).toBe("Data Link");
    });

    it("should return undefined when no links match the AI group", () => {
      const collection = new OGCCollection();
      collection.links = [
        {
          rel: "related",
          href: "http://example.com/test",
          type: "text/html",
          title: "Test Link",
          getIcon: () => "mocked-link-icon.png",
        },
      ];

      const dataAccessLinks = collection.getDataAccessLinks();
      expect(dataAccessLinks).toBeUndefined();
    });

    it("should extract subgroup from ai:group with subgroup", () => {
      const link = {
        rel: "related",
        href: "http://example.com/wms",
        type: "text/html",
        title: "WMS Link",
        "ai:group": "Data Access > wms",
        getIcon: () => "mocked-wms-icon.png",
      };

      const result = getSubgroup(link);
      expect(result).toBe("wms");
    });

    it("should return WMS links by subgroup", () => {
      const collection = new OGCCollection();
      collection.links = [
        {
          rel: "wms",
          href: "http://example.com/wms",
          type: "",
          title: "WMS Service",
          "ai:group": "Data Access > wms",
          getIcon: () => "mocked-wms-icon.png",
        },
        {
          rel: "wfs",
          href: "http://example.com/wfs",
          type: "",
          title: "WFS Service",
          "ai:group": "Data Access > wfs",
          getIcon: () => "mocked-wfs-icon.png",
        },
      ];

      const wmsLinks = collection.getWMSLinks();
      const wfsLinks = collection.getWFSLinks();

      expect(wmsLinks).toHaveLength(1);
      expect(wmsLinks?.[0].title).toBe("WMS Service");
      expect(wfsLinks).toHaveLength(1);
      expect(wfsLinks?.[0].title).toBe("WFS Service");
    });
  });
  describe("fallback mechanism for links without ai:group", () => {
    it("should infer ai:group for wms link based on rel field", () => {
      const collection = new OGCCollection();
      // Fallback link: no ai:group, only rel=wms
      collection.links = [
        {
          rel: RelationType.WMS,
          href: "https://geoserver.example.com/wms",
          type: "",
          title: "seamap:SeamapAus_VIC_statewide_habitats_2023",
        },
      ];

      const wmsLinks = collection.getWMSLinks();
      expect(wmsLinks).toHaveLength(1);
      expect(wmsLinks?.[0].title).toBe(
        "seamap:SeamapAus_VIC_statewide_habitats_2023"
      );
      // Verify ai:group was inferred correctly
      expect(wmsLinks?.[0]["ai:group"]).toBe("Data Access > wms");
    });

    it("should infer ai:group for wfs link based on rel field", () => {
      const collection = new OGCCollection();
      // Fallback link: no ai:group, only rel=wfs
      collection.links = [
        {
          rel: RelationType.WFS,
          href: "https://geoserver.example.com/wfs",
          type: "",
          title: "SeamapAus_VIC_statewide_habitats_2023",
        },
      ];

      const wfsLinks = collection.getWFSLinks();
      expect(wfsLinks).toHaveLength(1);
      expect(wfsLinks?.[0].title).toBe("SeamapAus_VIC_statewide_habitats_2023");
      // Verify ai:group was inferred correctly
      expect(wfsLinks?.[0]["ai:group"]).toBe("Data Access > wfs");
    });

    it("should include fallback wms/wfs links in getDataAccessLinks", () => {
      const collection = new OGCCollection();
      // Mix of ai:group links and fallback links
      collection.links = [
        {
          rel: RelationType.WMS,
          href: "https://geoserver.example.com/wms",
          type: "",
          title: "WMS Fallback",
        },
        {
          rel: RelationType.WFS,
          href: "https://geoserver.example.com/wfs",
          type: "",
          title: "WFS Fallback",
        },
      ];

      const dataAccessLinks = collection.getDataAccessLinks();
      expect(dataAccessLinks).toHaveLength(2);
    });

    it("should not override existing ai:group with inferred value", () => {
      const collection = new OGCCollection();
      // Link already has ai:group, should not be overridden
      collection.links = [
        {
          rel: RelationType.WMS,
          href: "https://geoserver.example.com/wms",
          type: "",
          title: "WMS With AI Group",
          "ai:group": "Data Access > wms",
        },
      ];

      const wmsLinks = collection.getWMSLinks();
      expect(wmsLinks?.[0]["ai:group"]).toBe("Data Access > wms");
    });

    it("should include fallback wms links in getAllAIGroupedLinks", () => {
      const collection = new OGCCollection();
      collection.links = [
        {
          rel: RelationType.WMS,
          href: "https://geoserver.example.com/wms",
          type: "",
          title: "WMS Fallback",
        },
        {
          rel: RelationType.RELATED,
          href: "https://example.com/related",
          type: "text/html",
          title: "Related Link",
        },
      ];

      const allGroupedLinks = collection.getAllAIGroupedLinks();
      // Only WMS fallback link should be included, not the related link
      expect(allGroupedLinks).toHaveLength(1);
      expect(allGroupedLinks?.[0].title).toBe("WMS Fallback");
    });
  });

  describe("isImosOnly", () => {
    it.each([
      [["imos"], true],
      [["IMOS"], true],
      [["aims"], false],
      [["csiro"], false],
      [["imos", "aims"], false],
      [["imos", "csiro"], false],
      [[], false],
      [undefined, false],
    ])(
      "treats dataset_group %s as isImosOnly = %s",
      (datasetGroup, expected) => {
        const collection = new OGCCollection();
        collection.properties = { dataset_group: datasetGroup };

        expect(collection.isImosOnly()).toBe(expected);
      }
    );
  });

  describe("original netcdfs", () => {
    const originalNetcdfsLink = {
      href: "http://localhost:8080/api/v1/ogc/original_netcdfs",
      rel: "file-list",
      type: "application/x-netcdf",
      title: "original_netcdfs",
    };

    it("finds the file-list link titled original_netcdfs", () => {
      const collection = new OGCCollection();
      collection.links = [
        { rel: "summary", href: "", type: "", title: "a.parquet" },
        originalNetcdfsLink,
      ];

      expect(collection.hasOriginalNetcdfs()).toBe(true);
      expect(collection.getOriginalNetcdfsLink()?.title).toBe(
        "original_netcdfs"
      );
    });

    it.each([
      ["no links", undefined],
      [
        "a file-list link with another title",
        [{ ...originalNetcdfsLink, title: "other" }],
      ],
      [
        "an original_netcdfs title with another rel",
        [{ ...originalNetcdfsLink, rel: "related" }],
      ],
    ])("returns false for %s", (_, links) => {
      const collection = new OGCCollection();
      collection.links = links;

      expect(collection.hasOriginalNetcdfs()).toBe(false);
      expect(collection.getOriginalNetcdfsLink()).toBeUndefined();
    });
  });

  describe("getDownloadServiceType", () => {
    const summary = { rel: "summary", href: "", type: "", title: "a.parquet" };
    const fileList = {
      rel: "file-list",
      href: "",
      type: "",
      title: "original_netcdfs",
    };
    const wfs = { rel: "wfs", href: "", type: "", title: "layer" };
    const wfsByAIGroup = {
      rel: "related",
      href: "",
      type: "",
      title: "layer",
      "ai:group": "Data Access > wfs",
    };
    const wms = { rel: "wms", href: "", type: "", title: "layer" };
    const otherFileList = { ...fileList, title: "other" };

    it.each([
      [
        "cloud optimised first",
        [wfs, fileList, summary],
        DownloadServiceType.CloudOptimised,
      ],
      [
        "original netcdfs before WFS",
        [wfs, fileList],
        DownloadServiceType.OriginalNetcdfs,
      ],
      ["WFS from rel", [wms, wfs], DownloadServiceType.WFS],
      ["WFS from ai:group", [wfsByAIGroup], DownloadServiceType.WFS],
      [
        "unavailable for other links",
        [wms, otherFileList],
        DownloadServiceType.Unavailable,
      ],
      ["unavailable for empty links", [], DownloadServiceType.Unavailable],
      ["unavailable for no links", undefined, DownloadServiceType.Unavailable],
    ])("returns %s", (_, links, expected) => {
      const collection = new OGCCollection();
      collection.links = links;

      expect(collection.getDownloadServiceType()).toBe(expected);
    });
  });

  describe("getCODatasetLabel", () => {
    const notebookLink = (
      keyName: string,
      title: string,
      description?: string
    ) => ({
      rel: "related",
      type: "application/x-ipynb+json",
      href: `https://github.com/aodn/aodn_cloud_optimised/blob/main/notebooks/${keyName}.ipynb`,
      title,
      description,
    });

    it("uses the description of the key's notebook link", () => {
      const collection = new OGCCollection();
      collection.links = [
        notebookLink(
          "radar_newcastle",
          OPTIMIZED_PYTHON_NOTEBOOK_LINK_TITLE,
          "  Ocean Radar - Newcastle site - Sea water velocity - Delayed mode "
        ),
      ];

      expect(collection.getCODatasetLabel("radar_newcastle.zarr")).toBe(
        "Ocean Radar - Newcastle site - Sea water velocity - Delayed mode"
      );
    });

    it("prefers the description over the text after the dash in the title", () => {
      const collection = new OGCCollection();
      collection.links = [
        notebookLink(
          "animal_ctd",
          `${OPTIMIZED_PYTHON_NOTEBOOK_LINK_TITLE} - Real time - CTD profile`,
          "Animal tracking - CTD profile - Real time"
        ),
      ];

      expect(collection.getCODatasetLabel("animal_ctd.parquet")).toBe(
        "Animal tracking - CTD profile - Real time"
      );
    });

    it("ignores the description of another notebook link to the same file", () => {
      const collection = new OGCCollection();
      collection.links = [
        notebookLink(
          "radar_newcastle",
          "Python notebook example",
          "Not the dataset name"
        ),
        notebookLink("radar_newcastle", OPTIMIZED_PYTHON_NOTEBOOK_LINK_TITLE),
      ];

      expect(collection.getCODatasetLabel("radar_newcastle.zarr")).toBe(
        "radar_newcastle"
      );
    });

    it("does not use another key's notebook link description", () => {
      const collection = new OGCCollection();
      collection.links = [
        notebookLink(
          "animal_gps",
          OPTIMIZED_PYTHON_NOTEBOOK_LINK_TITLE,
          "Animal tracking - GPS"
        ),
      ];

      expect(collection.getCODatasetLabel("animal_ctd.parquet")).toBe(
        "animal_ctd"
      );
    });

    it("falls back to the text after the dash for a blank description", () => {
      const collection = new OGCCollection();
      collection.links = [
        notebookLink(
          "animal_ctd",
          `${OPTIMIZED_PYTHON_NOTEBOOK_LINK_TITLE} - Real time - CTD profile`,
          "   "
        ),
      ];

      expect(collection.getCODatasetLabel("animal_ctd.parquet")).toBe(
        "Real time - CTD profile"
      );
    });

    it("uses the text after the dash in the key's notebook link title", () => {
      const collection = new OGCCollection();
      collection.links = [
        notebookLink(
          "animal_ctd",
          `${OPTIMIZED_PYTHON_NOTEBOOK_LINK_TITLE} - Real time - CTD profile`
        ),
        notebookLink(
          "radar_wave",
          `${OPTIMIZED_PYTHON_NOTEBOOK_LINK_TITLE} - Delayed mode - Wave`
        ),
      ];

      expect(collection.getCODatasetLabel("animal_ctd.parquet")).toBe(
        "Real time - CTD profile"
      );
      expect(collection.getCODatasetLabel("radar_wave.zarr")).toBe(
        "Delayed mode - Wave"
      );
    });

    it.each([
      ["no links", undefined],
      [
        "a notebook link with no name after the title",
        [notebookLink("animal_ctd", OPTIMIZED_PYTHON_NOTEBOOK_LINK_TITLE)],
      ],
      [
        "only another key's notebook link",
        [
          notebookLink(
            "animal_gps",
            `${OPTIMIZED_PYTHON_NOTEBOOK_LINK_TITLE} - Real time - GPS`
          ),
        ],
      ],
      [
        "a notebook link with another title",
        [notebookLink("animal_ctd", "Python notebook example - CTD")],
      ],
    ])("falls back to the key without its extension for %s", (_, links) => {
      const collection = new OGCCollection();
      collection.links = links;

      expect(collection.getCODatasetLabel("animal_ctd.parquet")).toBe(
        "animal_ctd"
      );
    });
  });

  describe("getCODatasetReadableName", () => {
    const notebookLink = (
      keyName: string,
      title: string,
      description?: string
    ) => ({
      rel: "related",
      type: "application/x-ipynb+json",
      href: `https://github.com/aodn/aodn_cloud_optimised/blob/main/notebooks/${keyName}.ipynb`,
      title,
      description,
    });

    it("returns the description, else the text after the dash in the title", () => {
      const collection = new OGCCollection();
      collection.links = [
        notebookLink(
          "model_sea_level_anomaly_gridded_realtime",
          OPTIMIZED_PYTHON_NOTEBOOK_LINK_TITLE,
          "OceanCurrent - Gridded sea level anomaly - Near real time"
        ),
        notebookLink(
          "animal_ctd",
          `${OPTIMIZED_PYTHON_NOTEBOOK_LINK_TITLE} - Real time - CTD profile`
        ),
      ];

      expect(
        collection.getCODatasetReadableName(
          "model_sea_level_anomaly_gridded_realtime.zarr"
        )
      ).toBe("OceanCurrent - Gridded sea level anomaly - Near real time");
      expect(collection.getCODatasetReadableName("animal_ctd.parquet")).toBe(
        "Real time - CTD profile"
      );
    });

    it("accepts a key with no extension", () => {
      const collection = new OGCCollection();
      collection.links = [
        notebookLink(
          "model_sea_level_anomaly_gridded_realtime",
          OPTIMIZED_PYTHON_NOTEBOOK_LINK_TITLE,
          "OceanCurrent - Gridded sea level anomaly - Near real time"
        ),
      ];

      expect(
        collection.getCODatasetReadableName(
          "model_sea_level_anomaly_gridded_realtime"
        )
      ).toBe("OceanCurrent - Gridded sea level anomaly - Near real time");
    });

    it.each([
      ["no links", undefined],
      [
        "a notebook link with no name after the title",
        [notebookLink("animal_ctd", OPTIMIZED_PYTHON_NOTEBOOK_LINK_TITLE)],
      ],
      [
        "only another key's notebook link",
        [
          notebookLink(
            "animal_gps",
            OPTIMIZED_PYTHON_NOTEBOOK_LINK_TITLE,
            "Animal tracking - GPS"
          ),
        ],
      ],
    ])("is undefined for %s", (_, links) => {
      const collection = new OGCCollection();
      collection.links = links;

      expect(
        collection.getCODatasetReadableName("animal_ctd.parquet")
      ).toBeUndefined();
    });
  });

  describe("isIntegrated", () => {
    it.each([
      [["imos"], false],
      [["aims"], false],
      [["imos", "aims"], true],
      [["IMOS", "csiro"], true],
      [[], false],
      [undefined, false],
    ])(
      "treats dataset_group %s as isIntegrated = %s",
      (datasetGroup, expected) => {
        const collection = new OGCCollection();
        collection.properties = { dataset_group: datasetGroup };

        expect(collection.isIntegrated()).toBe(expected);
      }
    );
  });
});
