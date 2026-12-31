import "@atcute/atproto";
import type { Client } from "@atcute/client";
import type { ActorIdentifier, Nsid } from "@atcute/lexicons/syntax";
import { DEFAULT_LANG, isNewerRecord, type LanguageGroup, type PdsRecord } from "./records";

const COLLECTIONS = ["blue.pronouns.name", "blue.pronouns.pronoun"] as const;

export async function publishProfile(rpc: Client, did: ActorIdentifier, groups: LanguageGroup[]) {
  const records = await Promise.all(
    COLLECTIONS.map((collection) => listRecords(rpc, did, collection)),
  );
  const timestamp = new Date().toISOString();
  const writes = COLLECTIONS.flatMap((collection, index) =>
    getCollectionWrites(collection, records[index] ?? [], groups, timestamp),
  );
  if (writes.length === 0) return;
  if (writes.length > 200) {
    throw new Error(
      "This update contains more than 200 record changes. Save fewer changes at a time.",
    );
  }
  const response = await rpc.post("com.atproto.repo.applyWrites", {
    input: { repo: did, writes },
    as: null,
  });
  if (!response.ok) throw new Error(response.data.message ?? "Unable to publish records");
}

async function listRecords(rpc: Client, repo: ActorIdentifier, collection: Nsid) {
  const records: PdsRecord[] = [];
  let cursor: string | undefined;
  do {
    const response = await rpc.get("com.atproto.repo.listRecords", {
      params: { repo, collection, limit: 100, cursor },
    });
    if (!response.ok) throw new Error(response.data.message ?? "Unable to read records");
    records.push(...(response.data.records as unknown as PdsRecord[]));
    cursor = response.data.cursor;
  } while (cursor);
  return records;
}

function getCollectionWrites(
  collection: (typeof COLLECTIONS)[number],
  records: PdsRecord[],
  groups: LanguageGroup[],
  timestamp: string,
) {
  const current = new Map<string, PdsRecord>();
  for (const record of records) {
    const key = getEntryKey(record.value.lang ?? DEFAULT_LANG, record.value.value);
    const existing = current.get(key);
    if (!existing || isNewerRecord(record, existing)) current.set(key, record);
  }

  const kept = new Set<PdsRecord>();
  const writes: Write[] = [];
  for (const group of groups) {
    const [entries, preferred] =
      collection === "blue.pronouns.name"
        ? [group.names, group.preferredNames]
        : [group.pronouns, group.preferredPronouns];
    for (const [sortOrder, value] of entries.entries()) {
      const fields = { value, preferred: preferred.includes(value), lang: group.lang, sortOrder };
      const record = current.get(getEntryKey(group.lang, value));
      if (!record || kept.has(record)) {
        writes.push({
          $type: "com.atproto.repo.applyWrites#create",
          collection,
          value: { $type: collection, ...fields, createdAt: timestamp, updatedAt: timestamp },
        });
        continue;
      }

      kept.add(record);
      const isUnchanged =
        record.value.value === value &&
        record.value.preferred === fields.preferred &&
        record.value.lang === group.lang &&
        record.value.sortOrder === sortOrder;
      if (isUnchanged) continue;
      writes.push({
        $type: "com.atproto.repo.applyWrites#update",
        collection,
        rkey: getRecordKey(record),
        value: { ...record.value, $type: collection, ...fields, updatedAt: timestamp },
      });
    }
  }

  for (const record of records) {
    if (kept.has(record)) continue;
    writes.push({
      $type: "com.atproto.repo.applyWrites#delete",
      collection,
      rkey: getRecordKey(record),
    });
  }
  return writes;
}

function getEntryKey(lang: string, value: string) {
  return JSON.stringify([lang, value.toLocaleLowerCase()]);
}

function getRecordKey(record: PdsRecord) {
  return record.uri.slice(record.uri.lastIndexOf("/") + 1);
}

type Write =
  | {
      $type: "com.atproto.repo.applyWrites#create";
      collection: Nsid;
      value: Record<string, unknown>;
    }
  | {
      $type: "com.atproto.repo.applyWrites#delete";
      collection: Nsid;
      rkey: string;
    }
  | {
      $type: "com.atproto.repo.applyWrites#update";
      collection: Nsid;
      rkey: string;
      value: Record<string, unknown>;
    };
