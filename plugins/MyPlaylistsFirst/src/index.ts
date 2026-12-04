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

	const best = matches[0];
	if (settings.replaceTopHit && isTopHitWorthy(best)) {
		const top = { type: "PLAYLISTS", value: best.pl.raw };
		if (Array.isArray(res.topHits)) res.topHits = [top, ...res.topHits.filter((t) => (t as { value?: { uuid?: string } })?.value?.uuid !== best.pl.raw.uuid)];
		else if ("topHits" in res) res.topHits = top;
		else res.topHit = top;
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
redux.intercept("search/SEARCH_RESULT_SUCCESS", unloads, (payload) => {
	const query = redux.store.getState().search?.searchPhrase ?? "";
	if (boost(payload as unknown as SearchResult, query)) trace.log(`Boosted search "${query}" (redux).`);
});

void refresh(0);
