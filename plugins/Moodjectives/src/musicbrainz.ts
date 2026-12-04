import { GENRE_WHITELIST } from "./genreList";
import { trace } from "./index.safe";

// MusicBrainz artist genres. Default source since Last.fm put its read API
// (artist.getTopTags, artist.getInfo, …) behind a Pro subscription (error 33,
// seen 2026-12-04). Free, no key, but rate-limited to ~1 request per second per
// IP, answering 503 when exceeded. So:
//  - every request runs on one serialized queue with >= 1.1 s between calls
//  - a 503 is retried twice with growing pauses
//  - results are cached in localStorage for 30 days (artist genres barely
//    change), so only the very first naming of a mix pays the wait
//  - failures are NOT cached, the next redraw simply tries again

const MIN_GAP_MS = 1100;
const CACHE_KEY = "moodjectives:mb-artist-genres";
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

let chain: Promise<unknown> = Promise.resolve();
let lastCall = 0;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Runs `fn` on a serialized queue that never fires faster than MIN_GAP_MS. */
function throttle<T>(fn: () => Promise<T>): Promise<T> {
	const run = async (): Promise<T> => {
		const wait = Math.max(0, MIN_GAP_MS - (Date.now() - lastCall));
		if (wait > 0) await sleep(wait);
		lastCall = Date.now();
		return fn();
	};
	const result = chain.then(run, run);
	chain = result.catch(() => undefined);
	return result;
}

async function mbFetch<T>(url: string): Promise<T> {
	for (let attempt = 0; ; attempt++) {
		const res = await throttle(() => fetch(url, { headers: { Accept: "application/json" } }));
		if (res.status === 503 && attempt < 2) {
			await sleep(2000 * (attempt + 1));
			continue;
		}
		if (!res.ok) throw new Error(`MusicBrainz ${res.status}`);
		return (await res.json()) as T;
	}
}

type Cache = Record<string, { t: number; g: string[] }>;
const loadCache = (): Cache => {
	try {
		return JSON.parse(localStorage.getItem(CACHE_KEY) || "{}") as Cache;
	} catch {
		return {};
	}
};
const cache = loadCache();
const saveCache = (): void => {
	try {
		localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
	} catch {
		/* storage full: the in-memory cache still works this session */
	}
};

interface Named {
	name: string;
	count?: number;
}
interface MbArtist {
	id: string;
	score?: number;
	genres?: Named[];
	tags?: Named[];
}

/** Curated MB genres first (most votes first), then whitelisted free-form tags. */
const genresOf = (a: MbArtist | undefined): string[] => {
	const byCount = (list?: Named[]): string[] =>
		[...(list ?? [])].sort((x, y) => (y.count ?? 0) - (x.count ?? 0)).map((t) => t.name.toLowerCase());
	const out = byCount(a?.genres).filter((n) => GENRE_WHITELIST.has(n));
	for (const t of byCount(a?.tags)) if (GENRE_WHITELIST.has(t) && !out.includes(t)) out.push(t);
	return out;
};

/** Genres of an artist by name, lower-case, strongest first. [] if unknown. */
export async function fetchArtistGenresMb(artist: string): Promise<string[]> {
	const key = artist.toLowerCase();
	const hit = cache[key];
	if (hit && Date.now() - hit.t < CACHE_TTL_MS) return hit.g;
	try {
		const search = new URL("https://musicbrainz.org/ws/2/artist");
		search.searchParams.set("query", `artist:"${artist.replace(/"/g, "")}"`);
		search.searchParams.set("limit", "1");
		search.searchParams.set("fmt", "json");
		const found = (await mbFetch<{ artists?: MbArtist[] }>(search.toString())).artists?.[0];
		let genres: string[] = [];
		// Weak matches are other artists with a similar name: better no genres than wrong ones.
		if (found && (found.score ?? 100) >= 90) {
			const full = await mbFetch<MbArtist>(`https://musicbrainz.org/ws/2/artist/${found.id}?inc=genres+tags&fmt=json`);
			genres = genresOf(full);
		}
		cache[key] = { t: Date.now(), g: genres };
		saveCache();
		return genres;
	} catch (err) {
		trace.warn(`MusicBrainz genres failed for "${artist}" (will retry later).`, err);
		return [];
	}
}
