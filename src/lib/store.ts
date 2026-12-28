import fs from "fs";
import path from "path";
import crypto from "crypto";
import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} from "@aws-sdk/client-s3";
import type { BatchMeta, KnockOffResult, RawRow, State } from "./types";

/**
 * Storage for the saved carry-forward, saved batches (knock-off Excel files) and undo snapshots.
 *
 *  - On Vercel (or anywhere R2_BUCKET is set) everything lives in a Cloudflare R2 bucket (object storage):
 *        state.json            carry-forward + batch list      (the "commit point")
 *        batches/<id>.xlsx     knock-off output of each saved batch
 *        snapshots/<id>.json   state before each saved batch   (used by Undo, also works as a backup)
 *        previews/<id>.xlsx    short-lived preview downloads    (auto-removed after 24 h)
 *  - Without R2_BUCKET (your own PC) the same files are kept in the ./data folder (or DATA_DIR).
 */

export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const STATE_KEY = "state.json";

interface Backend {
  get(key: string): Promise<Buffer | null>;
  put(key: string, data: Buffer | string, contentType?: string): Promise<void>;
  del(key: string): Promise<void>;
  list(prefix: string): Promise<{ key: string; modified: Date }[]>;
}

/* ───────────── Cloudflare R2 (S3-compatible) ───────────── */
let s3: S3Client | null = null;
function client(): S3Client {
  if (!s3) {
    const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_ENDPOINT } = process.env;
    if (!R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || (!R2_ACCOUNT_ID && !R2_ENDPOINT))
      throw new Error("Storage is not configured: set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET.");
    s3 = new S3Client({
      region: "auto",
      endpoint: R2_ENDPOINT || `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      forcePathStyle: !!R2_ENDPOINT, // only for testing against another S3-compatible server
      credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
    });
  }
  return s3;
}
const bucket = () => process.env.R2_BUCKET as string;

const r2: Backend = {
  async get(key) {
    try {
      const r = await client().send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
      return Buffer.from(await r.Body!.transformToByteArray());
    } catch (e: any) {
      if (e?.name === "NoSuchKey" || e?.$metadata?.httpStatusCode === 404) return null;
      throw e;
    }
  },
  async put(key, data, contentType) {
    await client().send(
      new PutObjectCommand({
        Bucket: bucket(),
        Key: key,
        Body: typeof data === "string" ? Buffer.from(data, "utf8") : data,
        ContentType: contentType,
      })
    );
  },
  async del(key) {
    await client().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
  },
  async list(prefix) {
    const out: { key: string; modified: Date }[] = [];
    let token: string | undefined;
    do {
      const r = await client().send(new ListObjectsV2Command({ Bucket: bucket(), Prefix: prefix, ContinuationToken: token }));
      for (const o of r.Contents ?? []) if (o.Key) out.push({ key: o.Key, modified: o.LastModified ?? new Date(0) });
      token = r.IsTruncated ? r.NextContinuationToken : undefined;
    } while (token);
    return out;
  },
};

/* ───────────── local disk (own PC) ───────────── */
const DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
function walk(dir: string, base = ""): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name), base + d.name + "/") : [base + d.name]));
}
const disk: Backend = {
  async get(key) {
    try {
      return fs.readFileSync(path.join(DIR, key));
    } catch {
      return null;
    }
  },
  async put(key, data) {
    const file = path.join(DIR, key);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + ".tmp";
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, file);
  },
  async del(key) {
    fs.rmSync(path.join(DIR, key), { force: true });
  },
  async list(prefix) {
    return walk(DIR)
      .filter((k) => k.startsWith(prefix) && !k.endsWith(".tmp"))
      .map((k) => ({ key: k, modified: fs.statSync(path.join(DIR, k)).mtime }));
  },
};

function backend(): Backend {
  if (process.env.R2_BUCKET) return r2;
  if (process.env.VERCEL) throw new Error("Storage is not configured: R2_BUCKET (and the other R2_* settings) are missing in Vercel.");
  return disk;
}

/* ───────────── state ───────────── */
export const emptyState = (): State => ({ customers: {}, batches: [] });

export async function loadState(): Promise<State> {
  const b = await backend().get(STATE_KEY);
  if (!b) return emptyState(); // nothing saved yet
  try {
    return JSON.parse(b.toString("utf8")) as State;
  } catch {
    // never silently start from empty: the next save would overwrite the real data
    throw new Error("Saved data (state.json) could not be read. Nothing was changed - restore it from your backup.");
  }
}

/** Raw saved state for the "Download backup" button. */
export async function readStateRaw(): Promise<Buffer | null> {
  return backend().get(STATE_KEY);
}

/** Identity of one raw line; used to avoid processing the same line twice across uploads. */
export const rowKey = (r: RawRow) =>
  [r.customerNo, r.docNo, r.docType, r.product, r.sort, Math.round(r.debit * 100), Math.round(r.credit * 100)].join("|");

export const sha256 = (b: Buffer) => crypto.createHash("sha256").update(b).digest("hex");

/** "<input name> - knock off.xlsx" */
export const knockOffFileName = (inputName: string) =>
  (inputName.replace(/\.xlsx$/i, "").trim() || "knock off") + " - knock off.xlsx";

export async function commitBatch(
  prev: State,
  result: KnockOffResult,
  freshRows: RawRow[],
  meta: { label: string; fileName: string; fileHash: string; skippedDuplicates: number; customers: string[] },
  xlsx: Buffer
): Promise<BatchMeta> {
  const b = backend();
  const id = crypto.randomUUID().slice(0, 8);
  const next: State = JSON.parse(JSON.stringify(prev));

  for (const o of result.carry) {
    const c = next.customers[o.customerNo] ?? {
      customerNo: o.customerNo,
      customerName: o.customerName,
      debits: [],
      credits: [],
      processedKeys: [],
    };
    c.customerName = o.customerName || c.customerName;
    c.debits = o.debits;
    c.credits = o.credits;
    next.customers[o.customerNo] = c;
  }
  for (const r of freshRows) next.customers[r.customerNo].processedKeys.push(rowKey(r));

  const batch: BatchMeta = {
    id,
    label: meta.label || nextBatchLabel(next.batches),
    fileName: meta.fileName,
    fileHash: meta.fileHash,
    createdAt: new Date().toISOString(),
    rowsProcessed: freshRows.length,
    skippedDuplicates: meta.skippedDuplicates,
    summary: result.summary,
    customers: meta.customers,
  };
  next.batches.push(batch);

  // files first, state.json last: if anything fails half-way the saved state is still the old, consistent one
  await b.put(`snapshots/${id}.json`, JSON.stringify(prev), "application/json");
  await b.put(`batches/${id}.xlsx`, xlsx, XLSX_TYPE);
  await b.put(STATE_KEY, JSON.stringify(next), "application/json");
  return batch;
}

/** "Batch N" with N above every number still in use, so labels do not repeat after a delete. */
function nextBatchLabel(batches: BatchMeta[]): string {
  const used = batches.map((x) => Number(/^Batch (\d+)$/.exec(x.label)?.[1] ?? 0));
  return `Batch ${Math.max(batches.length, ...used) + 1}`;
}

const customersOf = (batch: BatchMeta) => batch.summary.map((s) => s.customerNo);
/** Every party that was in the batch's file (older batches only recorded the processed ones). */
const fileCustomersOf = (batch: BatchMeta) => [...new Set([...customersOf(batch), ...(batch.customers ?? [])])];

export interface DeleteBlocker {
  customerNo: string;
  customerName: string;
  batchLabels: string[]; // later batches that also contain this customer
}

/** Customers that stop a batch from being deleted. An empty list means it can be deleted. */
export function deleteBlockers(state: State, id: string): DeleteBlocker[] {
  const at = state.batches.findIndex((x) => x.id === id);
  if (at < 0) return [];
  const target = state.batches[at];

  const elsewhere = new Map<string, string[]>(); // customer no -> labels of later batches
  // only batches saved AFTER this one build on its carry-forward
  for (const other of state.batches.slice(at + 1)) {
    for (const custNo of fileCustomersOf(other)) {
      const labels = elsewhere.get(custNo);
      if (labels) labels.push(other.label);
      else elsewhere.set(custNo, [other.label]);
    }
  }

  return fileCustomersOf(target)
    .filter((no) => elsewhere.has(no))
    .map((no) => ({ customerNo: no, customerName: state.customers[no]?.customerName ?? "", batchLabels: elsewhere.get(no)! }));
}

export type DeleteResult =
  | { status: "deleted"; batch: BatchMeta }
  | { status: "blocked"; batch: BatchMeta; blockers: DeleteBlocker[] }
  | { status: "not_found" };

/**
 * Removes one batch and puts its customers back to how they were before it was saved.
 * Only safe when no later batch contains any of those customers.
 */
async function removeBatch(st: State, batch: BatchMeta) {
  const b = backend();
  const snap = await b.get(`snapshots/${batch.id}.json`);
  if (!snap) throw new Error(`The snapshot of "${batch.label}" is missing. Nothing was changed.`);
  const before = JSON.parse(snap.toString("utf8")) as State;

  // only this batch's customers: the rest of the old snapshot may be out of date
  for (const custNo of customersOf(batch)) {
    const old = before.customers[custNo];
    if (old) st.customers[custNo] = old;
    else delete st.customers[custNo];
  }
  st.batches = st.batches.filter((x) => x.id !== batch.id);

  // state.json first: a leftover file is harmless, a listed batch without its file is not
  await b.put(STATE_KEY, JSON.stringify(st), "application/json");
  await b.del(`snapshots/${batch.id}.json`);
  await b.del(`batches/${batch.id}.xlsx`);
}

/** Deletes a batch, only if no later batch depends on it. */
export async function deleteBatch(id: string): Promise<DeleteResult> {
  const st = await loadState();
  const batch = st.batches.find((x) => x.id === id);
  if (!batch) return { status: "not_found" };

  const blockers = deleteBlockers(st, id);
  if (blockers.length) return { status: "blocked", batch, blockers };

  await removeBatch(st, batch);
  return { status: "deleted", batch };
}

export async function undoLastBatch(): Promise<BatchMeta | null> {
  const st = await loadState();
  const last = st.batches[st.batches.length - 1];
  if (!last) return null;
  await removeBatch(st, last);
  return last;
}

const safeId = (id: string) => /^[a-z0-9-]+$/i.test(id);

export async function readBatchFile(id: string): Promise<Buffer | null> {
  if (!safeId(id)) return null;
  return backend().get(`batches/${id}.xlsx`);
}

/* ───────────── previews (download before saving) ───────────── */
export async function savePreview(id: string, xlsx: Buffer) {
  await backend().put(`previews/${id}.xlsx`, xlsx, XLSX_TYPE);
}
export async function readPreview(id: string): Promise<Buffer | null> {
  if (!safeId(id)) return null;
  return backend().get(`previews/${id}.xlsx`);
}
export async function purgeOldPreviews(maxAgeMs = 24 * 3600 * 1000) {
  const b = backend();
  const old = (await b.list("previews/")).filter((o) => Date.now() - o.modified.getTime() > maxAgeMs);
  for (const o of old) await b.del(o.key);
}

/** Deletes ALL saved data (carry-forward, batches, snapshots, previews). */
export async function clearAll() {
  const b = backend();
  for (const o of await b.list("")) await b.del(o.key);
}