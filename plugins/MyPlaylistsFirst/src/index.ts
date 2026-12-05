import { redux } from "@luna/lib";

import { trace, unloads } from "./index.safe";
import { itemKey, refresh, type HitType } from "./library";
import { findMatches, ofType, topMatches } from "./match";
import { settings, Settings } from "./Settings";

export { Settings, unloads };

// How it works: TIDAL's search answer is rewritten before the UI sees it, so
// your library shows up in TIDAL's own result layout (top hit + playlist row)
// instead of in a home-made box. Two hooks, both idempotent, so it does not
// matter if one search passes through both:
//  1. fetch: the v1/v2 search responses (covers popover and search page,
//     whatever state layer TIDAL uses internally).
//  2. redux "search/SEARCH_RESULT_SUCCESS": the payload before the reducer.

type Hit = { type?: string; value?: { uuid?: string; id?: number | string } };
type Paged = { items?: { uuid?: string; id?: number | string }[]; totalNumberOfItems?: number };
type SearchResult = { topHit?: unknown; topHits?: unknown; directHits?: unknown; [k: string]: unknown };

const LISTS: Record<HitType, string> = { PLAYLISTS: "playlists", TRACKS: "tracks", ALBUMS: "albums", ARTISTS: "artists" };

/** Prepends `first` to a mixed { type, value } list, dropping their duplicates. */
const leadHits = (list: Hit[], first: Hit[]): Hit[] => {
	const keys = new Set(first.map((h) => itemKey(h.type ?? "", h.value)));
	return [...first, ...list.filter((h) => !keys.has(itemKey(h?.type ?? "", h?.value)))];
};

/**
 * Puts matching library items first: in every result list (playlists, tracks,
 * albums, artists), in "Top results" (`topHits`) and in the suggestion list
 * while typing (`directHits`). Idempotent. Returns true if anything changed.
 */
const boost = (res: SearchResult | undefined, query: string): boolean => {
	if (!res || typeof res !== "object") return false;
	const matches = findMatches(query);
	if (matches.length === 0) return false;
	let changed = false;

	for (const type of Object.keys(LISTS) as HitType[]) {
		const list = res[LISTS[type]] as Paged | undefined;
		if (!list || !Array.isArray(list.items)) continue;
		const mine = ofType(matches, type);
		if (mine.length === 0) continue;
		const keys = new Set(mine.map((m) => m.item.key));
		const rest = list.items.filter((x) => !keys.has(itemKey(type, x)));
		const added = mine.length - (list.items.length - rest.length);
		list.items = [...mine.map((m) => m.item.raw), ...rest];
		if (typeof list.totalNumberOfItems === "number") list.totalNumberOfItems += added;
		changed = true;
	}

	if (settings.replaceTopHit) {
		const tops: Hit[] = topMatches(matches).map((m) => ({ type: m.item.type, value: m.item.raw }));
		if (tops.length > 0) {
			// TIDAL 2.48: lists of { type, value }. Older clients: one object.
			if (Array.isArray(res.topHits)) res.topHits = leadHits(res.topHits as Hit[], tops);
			else if (res.topHits && typeof res.topHits === "object") res.topHits = tops[0];
			else if (res.topHit && typeof res.topHit === "object") res.topHit = tops[0];
			if (Array.isArray(res.directHits)) res.directHits = leadHits(res.directHits as Hit[], tops);
			changed = true;
		}
	}
	return changed;
};

// --- 1. fetch hook -----------------------------------------------------------
// Search: /v1/search, /v1/search/top-hits, /v2/search/. Suggestions while typing: /v2/suggestions/.
const SEARCH_URL = /\/v[12]\/(search(\/top-hits)?|suggestions)\/?(\?|$)/;
const origFetch = window.fetch;
let active = true;

const searchQuery = (input: RequestInfo | URL): string | null => {
	const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
	if (!SEARCH_URL.test(raw)) return null;
	try {
		return new URL(raw, location.href).searchParams.get("query");
	} catch {
		return null;
	}
};

const patchedFetch: typeof fetch = async (input, init) => {
	const res = await origFetch(input, init);
	if (!active) return res;
	const query = searchQuery(input);
	if (!query || !res.ok) return res;
	try {
		void refresh();
		const data = (await res.clone().json()) as SearchResult;
		if (!boost(data, query)) return res;
		trace.log(`Boosted search "${query}" (fetch).`);
		const headers = new Headers(res.headers);
		headers.delete("content-length");
		headers.delete("content-encoding");
		return new Response(JSON.stringify(data), { status: res.status, statusText: res.statusText, headers });
	} catch (err) {
		trace.warn("Search rewrite failed, passing original through:", err);
		return res;
	}
};
window.fetch = patchedFetch;
unloads.add(() => {
	active = false;
	// Only unwrap if nobody wrapped fetch after us; otherwise stay as a no-op.
	if (window.fetch === patchedFetch) window.fetch = origFetch;
});

// --- 2. redux hook -----------------------------------------------------------
redux.intercept("search/SET_SEARCH_PHRASE", unloads, () => {
	void refresh();
});
// TIDAL 2.48 dispatches { query, result } here (TidaLuna's types still show
// the bare result). Handle both.
redux.intercept("search/SEARCH_RESULT_SUCCESS", unloads, (payload) => {
	const p = payload as unknown as { query?: string; result?: SearchResult } & SearchResult;
	const result = p.result ?? p;
	const query = p.query ?? redux.store.getState().search?.searchPhrase ?? "";
	if (boost(result, query)) trace.log(`Boosted search "${query}" (redux).`);
});

void refresh(0);
