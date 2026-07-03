import { addDays, differenceInMonths, differenceInYears, getDate, getMonth, startOfDay } from "date-fns";
import { FieldValue } from "firebase-admin/firestore";
import { Hono } from "hono";
import type { Comment, CreateEntryInput, Entry, EntryDetail, MediaItem } from "@1111/shared";
import { db, storageBucket } from "../lib/firebase.js";
import { TtlCache } from "../lib/cache.js";
import { requireAuth, type AuthVariables } from "../middleware/auth.js";

export const entriesRouter = new Hono<{ Variables: AuthVariables }>();

const cache = new TtlCache<Entry[]>(24 * 60 * 60 * 1000);

// ─── Milestone helpers ────────────────────────────────────────────────────────

const MONTH_MILESTONES = [3, 6, 9];

function localDateFromIso(iso: string): Date {
	// Parse as local midnight to avoid UTC-offset shifting the day
	const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
	return new Date(year, month - 1, day);
}

function isMilestoneOnDate(entry: Entry, ref: Date): boolean {
	const d = localDateFromIso(entry.date);
	const months = differenceInMonths(ref, d);
	const years = differenceInYears(ref, d);
	const sameDayOfMonth = getDate(ref) === getDate(d);
	const sameDayAndMonth = sameDayOfMonth && getMonth(ref) === getMonth(d);

	if (sameDayAndMonth && years >= 1) return true; // year anniversary
	if (sameDayOfMonth && MONTH_MILESTONES.includes(months) && !sameDayAndMonth) return true; // 3/6/9 months

	return false;
}

// ─────────────────────────────────────────────────────────────────────────────

function entriesCol(coupleId: string) {
	return db.collection("couples").doc(coupleId).collection("entries");
}

async function getAllEntries(coupleId: string): Promise<Entry[]> {
	const cacheKey = `entries:${coupleId}`;
	const cached = cache.get(cacheKey);
	if (cached) return cached;

	const snapshot = await entriesCol(coupleId).orderBy("date", "asc").get();
	const entries: Entry[] = snapshot.docs.map((doc) => ({
		...(doc.data() as Omit<Entry, "id">),
		id: doc.id,
	}));

	cache.set(cacheKey, entries);
	return entries;
}

/**
 * Returns all entries for a couple, ordered by date ascending.
 * Results are cached for 24 hours.
 */
entriesRouter.get("/", async (c) => {
	const coupleId = c.req.param("coupleId")!;
	const entries = await getAllEntries(coupleId);
	return c.json(entries);
});

/**
 * Returns entries that hit a milestone today or tomorrow:
 * - Year anniversaries (same day + month, ≥1 year ago)
 * - 3, 6, or 9 month anniversaries (same day of month)
 * Computed in-memory from the already-cached entry list — no extra Firestore reads.
 */
entriesRouter.get("/milestones", async (c) => {
	const coupleId = c.req.param("coupleId")!;
	const allEntries = await getAllEntries(coupleId);

	const today = startOfDay(new Date());
	const tomorrow = startOfDay(addDays(today, 1));

	const milestones = allEntries.filter(
		(e) => isMilestoneOnDate(e, today) || isMilestoneOnDate(e, tomorrow),
	);

	return c.json(milestones);
});

/**
 * Returns a single entry by its Firestore ID, including all media and comments.
 * Also includes previousEntryId and nextEntryId for prev/next navigation.
 * Serves from the list cache when available to avoid an extra Firestore read.
 */
entriesRouter.get("/:entryId", async (c) => {
	const coupleId = c.req.param("coupleId")!;
	const entryId = c.req.param("entryId")!;
	const allEntries = await getAllEntries(coupleId);

	const index = allEntries.findIndex((e) => e.id === entryId);
	if (index === -1) return c.json({ error: "Not found" }, 404);

	const detail: EntryDetail = {
		...allEntries[index],
		n: index + 1,
		previousEntry: allEntries[index - 1] ?? null,
		nextEntry: allEntries[index + 1] ?? null,
	};

	return c.json(detail);
});

/**
 * Creates a new entry for the couple.
 * Increments the couple's total entry counter in metadata/stats.
 * Requires authentication.
 */
entriesRouter.post("/", requireAuth, async (c) => {
	const coupleId = c.req.param("coupleId")!;
	const userId = c.get("userId") as string;
	const body = await c.req.json<CreateEntryInput>();

	if (!body.title || !body.date || !Array.isArray(body.content)) {
		return c.json({ error: "Missing required fields: title, date, content" }, 400);
	}

	const now = new Date().toISOString();
	const newEntry = {
		title: body.title,
		date: body.date,
		content: body.content,
		media: body.media ?? [],
		comments: [],
		createdBy: userId,
		createdAt: now,
		updatedAt: now,
	};

	const ref = await entriesCol(coupleId).add(newEntry);

	await db
		.collection("couples")
		.doc(coupleId)
		.collection("metadata")
		.doc("stats")
		.set({ totalEntries: FieldValue.increment(1) }, { merge: true });

	cache.invalidate(`entries:${coupleId}`);
	return c.json({ id: ref.id }, 201);
});

/**
 * Updates the editable fields of an entry (title, date, content).
 * Does not touch media or comments — those have dedicated endpoints.
 * Requires authentication.
 */
entriesRouter.put("/:entryId", requireAuth, async (c) => {
	const coupleId = c.req.param("coupleId")!;
	const entryId = c.req.param("entryId")!;
	const body = await c.req.json<Partial<Pick<Entry, "title" | "date" | "content">>>();

	const ref = entriesCol(coupleId).doc(entryId);
	const snap = await ref.get();
	if (!snap.exists) return c.json({ error: "Not found" }, 404);

	await ref.update({ ...body, updatedAt: new Date().toISOString() });
	cache.invalidate(`entries:${coupleId}`);
	return c.json({ ok: true });
});

/**
 * Adds a comment to an entry on behalf of the authenticated user.
 * The comment is appended atomically via Firestore arrayUnion.
 */
entriesRouter.post("/:entryId/comments", requireAuth, async (c) => {
	const coupleId = c.req.param("coupleId")!;
	const entryId = c.req.param("entryId")!;
	const userId = c.get("userId") as string;
	const { text, createdAt } = await c.req.json<{ text: string; createdAt?: string }>();

	if (!text?.trim()) return c.json({ error: "Comment text is required" }, 400);

	const ref = entriesCol(coupleId).doc(entryId);
	const snap = await ref.get();
	if (!snap.exists) return c.json({ error: "Entry not found" }, 404);

	const comment: Comment = {
		id: crypto.randomUUID(),
		userId,
		text: text.trim(),
		createdAt: createdAt ?? new Date().toISOString(),
	};

	await ref.update({
		comments: FieldValue.arrayUnion(comment),
		updatedAt: new Date().toISOString(),
	});

	cache.invalidate(`entries:${coupleId}`);
	return c.json(comment, 201);
});

/**
 * Uploads a media file to Firebase Storage and appends the resulting MediaItem
 * to the entry's media array. The owner is set to the authenticated user.
 * Requires authentication.
 */
entriesRouter.post("/:entryId/media", requireAuth, async (c) => {
	const coupleId = c.req.param("coupleId")!;
	const entryId = c.req.param("entryId")!;
	const userId = c.get("userId") as string;
	const authorName = c.get("userDisplayName") as string;

	const formData = await c.req.formData();
	const file = formData.get("file") as File | null;
	const mediaType = formData.get("type") as string | null;

	if (!file || !mediaType) {
		return c.json({ error: "Missing file or type" }, 400);
	}
	if (mediaType !== "image" && mediaType !== "video") {
		return c.json({ error: "type must be 'image' or 'video'" }, 400);
	}

	const ref = entriesCol(coupleId).doc(entryId);
	const snap = await ref.get();
	if (!snap.exists) return c.json({ error: "Entry not found" }, 404);

	const arrayBuffer = await file.arrayBuffer();
	const buffer = Buffer.from(arrayBuffer);
	const fileName = `entries-media/${coupleId}/${entryId}/${crypto.randomUUID()}-${file.name}`;
	const fileRef = storageBucket.file(fileName);

	await fileRef.save(buffer, { metadata: { contentType: file.type } });
	await fileRef.makePublic();

	const src = `https://storage.googleapis.com/${storageBucket.name}/${fileName}`;

	const mediaItem: MediaItem = {
		id: crypto.randomUUID(),
		owner: { uid: userId, displayName: authorName },
		src,
		type: mediaType,
		addedAt: new Date().toISOString(),
	};

	await ref.update({
		media: FieldValue.arrayUnion(mediaItem),
		updatedAt: new Date().toISOString(),
	});

	cache.invalidate(`entries:${coupleId}`);
	return c.json(mediaItem, 201);
});
