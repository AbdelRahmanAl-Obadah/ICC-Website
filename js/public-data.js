import { db } from "./firebase-init.js";
import * as live from "./firestore.js?v=public-baseline-1";
import {
  collection, getCountFromServer, getDocsFromServer, query, Timestamp, where,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export { FirestoreNotConfiguredError } from "./firestore.js?v=public-baseline-1";

const publicActive = new Set(["majors", "semesters", "subjects", "requirements", "treeNodes", "publicAdmins"]);
const reads = new Map();
let snapshot;
function loadSnapshot() {
  snapshot ??= fetch(new URL("../assets/public-site-data.json?v=read-budget-1", import.meta.url))
    .then((response) => {
      if (!response.ok) throw new Error("Public data file is unavailable");
      return response.json();
    });
  return snapshot;
}

function records(result) {
  return result.docs.map((document) => ({ ...document.data(), id: document.id }));
}

async function reconcile(name, baseline, since, verifyMembership) {
  const ref = collection(db, name);
  const filters = publicActive.has(name) ? [where("active", "==", true)] : [];
  const visible = query(ref, ...filters);
  // Shared course definitions/revisions predate timestamp tracking and are small.
  if (name === "courseDescriptions" || name === "courseCatalog") {
    return records(await getDocsFromServer(visible));
  }

  const changed = query(visible, where("updatedAt", ">=", Timestamp.fromDate(new Date(since))));
  const [count, changes] = await Promise.all([
    verifyMembership ? getCountFromServer(visible) : null,
    getDocsFromServer(changed),
  ]);
  const merged = new Map(baseline.map((record) => [record.id, record]));
  const withBundledResources = (record) => {
    const learningResources = merged.get(record.id)?.learningResources;
    if (!["subjects", "requirements"].includes(name) || !learningResources?.length) return record;
    const resources = new Map(learningResources.map((entry) => [entry.url, entry]));
    for (const entry of Array.isArray(record.learningResources) ? record.learningResources : []) {
      if (entry?.url) resources.set(entry.url, entry);
    }
    return { ...record, learningResources: [...resources.values()] };
  };
  for (const record of records(changes)) merged.set(record.id, withBundledResources(record));

  // A delete or unpublish won't appear in the public update query.
  if (count && merged.size !== count.data().count) return records(await getDocsFromServer(visible)).map(withBundledResources);
  return [...merged.values()];
}

const CACHE_MS = 15 * 60 * 1000;
const MEMBERSHIP_CHECK_MS = 60 * 60 * 1000;

async function readCollection(name, baseline, snapshotAt) {
  const key = `icc-public-v3:${name}`;
  const original = new Map(baseline.map((row) => [row.id, row]));
  let cache;
  try {
    cache = JSON.parse(localStorage.getItem(key) ?? sessionStorage.getItem(key));
  } catch {
    // Private browsing and storage limits are safe to ignore.
  }
  if (cache?.snapshotAt !== snapshotAt) cache = null;
  const cached = new Map(original);
  for (const id of cache?.removed ?? []) cached.delete(id);
  for (const row of cache?.overrides ?? []) cached.set(row.id, row);
  const current = [...cached.values()];
  if (cache && Date.now() - cache.checkedAt < CACHE_MS) return current;
  if (!db) return current;

  try {
    const now = Date.now();
    const verifyMembership = !cache || now - cache.membershipCheckedAt >= MEMBERSHIP_CHECK_MS;
    const result = await reconcile(name, current, cache?.since ?? snapshotAt, verifyMembership);
    const present = new Set(result.map((row) => row.id));
    let since = Date.parse(cache?.since ?? snapshotAt);
    const overrides = result.filter((row) => row !== original.get(row.id));
    for (const row of overrides) {
      const timestamp = row.updatedAt;
      if (typeof timestamp?.seconds === "number") {
        since = Math.max(since, timestamp.seconds * 1000);
      }
    }
    try {
      const saved = JSON.stringify({
        snapshotAt, checkedAt: now, since: new Date(since).toISOString(),
        membershipCheckedAt: verifyMembership ? now : cache.membershipCheckedAt,
        overrides, removed: [...original.keys()].filter((id) => !present.has(id)),
      });
      try {
        localStorage.setItem(key, saved);
      } catch {
        sessionStorage.setItem(key, saved);
      }
    } catch {
      // The page can still use the fetched data if session storage is full.
    }
    return result;
  } catch (error) {
    console.warn("[ICC] Using local public data for", name, error);
    return current;
  }
}

function read(name) {
  if (!reads.has(name)) {
    reads.set(name, loadSnapshot().then(({ data, snapshotAt }) =>
      readCollection(name, data[name] ?? [], snapshotAt)
    ));
  }
  return reads.get(name);
}

const sorted = (records) => [...records].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
export const getActiveMajors = async () => sorted(await read("majors"));
export const getMajorById = async (id) => (await read("majors")).find((major) => major.id === id) ?? null;
export const getSemestersForMajor = async (id) => sorted((await read("semesters")).filter((term) => term.majorId === id));
export const getRequirements = async () => sorted(await read("requirements"));
export const getRequirementsByCategory = async (category) => (await getRequirements()).filter((row) => row.category === category);
export const getActiveTreeNodes = async () => sorted(await read("treeNodes"));
export const getActivePublicAdmins = async () => sorted(await read("publicAdmins"));
export const getSiteContent = () => read("siteContent");

async function hydrate(subjects) {
  const [catalog, descriptions] = await Promise.all([read("courseCatalog"), read("courseDescriptions")]);
  return live.hydrateSubjects(db, subjects, { catalog, descriptions });
}

export const getActiveSubjects = async () => hydrate(sorted(await read("subjects")));
export const getSubjectsForMajor = async (id) => hydrate(sorted((await read("subjects")).filter((row) => row.majorId === id)));
export async function getSubjectById(id) {
  const subject = (await read("subjects")).find((row) => row.id === id);
  if (!subject) return null;
  const [hydrated] = await hydrate([subject]);
  return hydrated;
}

export async function getPublishedConfig() {
  return Object.fromEntries((await read("siteConfig"))
    .filter((row) => row.published && typeof row.published === "object")
    .map((row) => [row.id, row.published]));
}
