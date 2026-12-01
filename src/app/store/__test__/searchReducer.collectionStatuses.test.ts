import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { server } from "@/__mocks__/server";
import { fetchCollectionStatusesNoStore } from "../searchReducer";
import { DatasetStatus } from "../datasetEnums";
import store from "../store";

let requests = 0;
let requestedUrl: URL | undefined;

const answerWith = (response: () => Response) =>
  server.use(
    http.get("/api/v1/ogc/collections", ({ request }) => {
      requests++;
      requestedUrl = new URL(request.url);
      return response();
    })
  );

beforeAll(() => server.listen());
afterEach(() => {
  server.resetHandlers();
  requests = 0;
  requestedUrl = undefined;
});
afterAll(() => server.close());

describe("fetchCollectionStatusesNoStore", () => {
  it("reads the statuses of all the uuids in one request", async () => {
    answerWith(() =>
      HttpResponse.json({
        collections: [
          { id: "a", properties: { status: "onGoing" } },
          { id: "b", properties: { status: "completed" } },
          { id: "c", properties: { status: "" } },
        ],
        links: [],
        total: 3,
      })
    );

    await expect(
      store.dispatch(fetchCollectionStatusesNoStore(["a", "b", "c"])).unwrap()
    ).resolves.toEqual({
      a: DatasetStatus.ONGOING,
      b: DatasetStatus.COMPLETED,
    });
    expect(requests).toBe(1);
    expect(requestedUrl?.searchParams.get("properties")).toBe("id,status");
    expect(requestedUrl?.searchParams.get("filter")).toBe(
      "id IN ('a','b','c') AND page_size=3"
    );
  });

  it("gives up after two retries", async () => {
    answerWith(() => new HttpResponse(null, { status: 503 }));

    await expect(
      store.dispatch(fetchCollectionStatusesNoStore(["a"])).unwrap()
    ).rejects.toBeDefined();
    expect(requests).toBe(3);
  });
});
