import { afterEach, describe, expect, it, vi } from "vitest";
import { getProfileRecords } from "./records";

const DID = "did:plc:test";
const DID_DOCUMENT = {
  service: [{ type: "AtprotoPersonalDataServer", serviceEndpoint: "https://pds.example" }],
};

describe("getProfileRecords", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns no groups for a profile without records", async () => {
    stubFetch(Response.json(DID_DOCUMENT), () => Response.json({ records: [] }));

    await expect(getProfileRecords(DID)).resolves.toEqual({ groups: [] });
  });

  it("rejects when the DID document cannot be loaded", async () => {
    stubFetch(new Response(null, { status: 500 }), () => Response.json({ records: [] }));

    await expect(getProfileRecords(DID)).rejects.toThrow();
  });

  it("rejects when the data server cannot list records", async () => {
    stubFetch(Response.json(DID_DOCUMENT), () => new Response(null, { status: 502 }));

    await expect(getProfileRecords(DID)).rejects.toThrow();
  });
});

function stubFetch(didResponse: Response, listResponse: () => Response) {
  vi.stubGlobal("fetch", async (input: string | URL) =>
    String(input).startsWith("https://plc.directory/") ? didResponse : listResponse(),
  );
}
