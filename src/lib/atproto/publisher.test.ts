import type { Client } from "@atcute/client";
import { describe, expect, it, vi } from "vitest";
import { publishProfile } from "./publisher";
import type { LanguageGroup } from "./records";

const DID = "did:plc:test";
const CREATED_AT = "2026-01-01T00:00:00.000Z";

describe("publishProfile", () => {
  it("sends nothing when the profile is unchanged", async () => {
    const { post, rpc } = createClient([createRecord("a", "Ada", 0)]);

    await publishProfile(rpc, DID, [createProfile(["Ada"])]);

    expect(post).not.toHaveBeenCalled();
  });

  it("sends only the added entry of a profile with 128 names", async () => {
    const names = Array.from({ length: 127 }, (_, index) => `Name ${index}`);
    const { post, rpc } = createClient(names.map((name, i) => createRecord(`${i}`, name, i)));

    await publishProfile(rpc, DID, [createProfile([...names, "Ada"])]);

    expect(getWrites(post)).toMatchObject([
      { $type: "com.atproto.repo.applyWrites#create", value: { value: "Ada", sortOrder: 127 } },
    ]);
  });

  it("updates changed entries and deletes removed ones", async () => {
    const { post, rpc } = createClient([createRecord("a", "Ada", 0), createRecord("b", "Alex", 1)]);

    await publishProfile(rpc, DID, [{ ...createProfile(["Alex"]), preferredNames: ["Alex"] }]);

    expect(getWrites(post)).toMatchObject([
      {
        $type: "com.atproto.repo.applyWrites#update",
        rkey: "b",
        value: { createdAt: CREATED_AT, preferred: true, sortOrder: 0 },
      },
      { $type: "com.atproto.repo.applyWrites#delete", rkey: "a" },
    ]);
  });

  it("deletes duplicate records of an entry", async () => {
    const { post, rpc } = createClient([createRecord("a", "Ada", 0), createRecord("b", "Ada", 0)]);

    await publishProfile(rpc, DID, [createProfile(["Ada"])]);

    expect(getWrites(post)).toMatchObject([
      { $type: "com.atproto.repo.applyWrites#delete", rkey: "a" },
    ]);
  });
});

function createClient(names: ReturnType<typeof createRecord>[]) {
  const post = vi.fn(async (_name: string, _options: { input: { writes: unknown[] } }) => ({
    ok: true,
  }));
  const get = async (_name: string, { params }: { params: { collection: string } }) => ({
    ok: true,
    data: { records: params.collection === "blue.pronouns.name" ? names : [] },
  });
  return { post, rpc: { get, post } as unknown as Client };
}

function createRecord(rkey: string, value: string, sortOrder: number) {
  return {
    uri: `at://${DID}/blue.pronouns.name/${rkey}`,
    value: {
      value,
      preferred: false,
      lang: "en",
      sortOrder,
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
    },
  };
}

function createProfile(names: string[]): LanguageGroup {
  return { lang: "en", names, preferredNames: [], pronouns: [], preferredPronouns: [] };
}

function getWrites(post: ReturnType<typeof createClient>["post"]) {
  return post.mock.calls[0]?.[1].input.writes;
}
