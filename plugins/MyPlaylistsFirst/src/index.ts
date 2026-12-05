import { redux } from "@luna/lib";

import { trace, unloads } from "./index.safe";
import { refresh } from "./library";
import { findMatches, isTopHitWorthy } from "./match";
import { settings, Settings } from "./Settings";

export { Settings, unloads };

// How it works: TIDAL's search answer is rewritten before the UI sees it, so
// your playlists show up in TIDAL's own result layout (top hit + playlist row)
// instead of in a home-made box. Two hooks, both idempotent, so it does not
// matter if one search passes through both:
//  1. fetch: the v1/v2 search responses (covers popover and search page,
//     whatever state layer TIDAL uses internally).
//  2. redux "search/SEARCH_RESULT_SUCCESS": the payload before the reducer.

type Paged = { items?: { uuid?: string }[]; totalNumberOfItems?: number };
type SearchResult = { playlists?: Paged; topHit?: unknown; topHits?: unknown; [k: string]: unknown };

/** Puts matching library playlists first. Returns true if anything changed. */
const boost = (res: SearchResult | undefined, query: string): boolean => {
	if (!res || typeof res !== "object") return false;
	const pls = res.playlists;
	// Track pickers & co. search without playlists: leave those alone.
	if (!pls || !Array.isArray(pls.items)) return false;
	const matches = findMatches(query);
	if (matches.length === 0) return false;

	const ids = new Set(matches.map((m) => m.pl.raw.uuid));
	const rest = pls.items.filter((p) => !ids.has(p?.uuid ?? ""));
	const added = pls.items.length - rest.length;
	pls.items = [...matches.map((m) => m.pl.raw), ...rest];
	if (typeof pls.totalNumberOfItems === "number") pls.totalNumberOfItems += matches.length - added;

	// The "Top results" tab and the search popover render `topHits`, a list of
	// { type, value } (TIDAL 2.48). Older clients had a single object there.
	const tops = matches.filter(isTopHitWorthy).map((m) => ({ type: "PLAYLISTS", value: m.pl.raw }));
	if (settings.replaceTopHit && tops.length > 0) {
		if (Array.isArray(res.topHits)) {
			const rest = (res.topHits as { type?: string; value?: { uuid?: string } }[]).filter(
				(t) => !(t?.type === "PLAYLISTS" && ids.has(t.value?.uuid ?? "")),
			);
			res.topHits = [...tops, ...rest];
		} else if ("topHits" in res) res.topHits = tops[0];
		else res.topHit = tops[0];
	}
	return true;
};

// --- 1. fetch hook -----------------------------------------------------------
const SEARCH_URL = /\/v[12]\/search(\/top-hits)?\/?(\?|$)/;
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
		await refresh();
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
