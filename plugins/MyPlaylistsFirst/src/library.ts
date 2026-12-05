import { getCredentials, TidalApi } from "@luna/lib";

import { trace } from "./index.safe";

// The user's library as raw v1 objects: own + followed playlists and saved
// tracks, albums and artists. v1 objects have (nearly) the shape TIDAL's search
// and suggestion answers use, so they can be dropped into those lists and the
// native UI renders them like any other hit.

export type HitType = "PLAYLISTS" | "TRACKS" | "ALBUMS" | "ARTISTS";

export type Raw = {
	id?: number | string;
	uuid?: string;
	title?: string;
	name?: string;
	artists?: { name?: string }[];
	creator?: { id?: number };
	[key: string]: unknown;
};

export type LibItem = {
	type: HitType;
	raw: Raw;
	/** uuid for playlists, id for everything else */
	key: string;
	/** own playlist (not followed) */
	isOwn: boolean;
	/** normalized title / name */
	norm: string;
	/** normalized title + artist names, for "song artist" queries */
	normFull: string;
};

let items: LibItem[] = [];
let loadedAt = 0;
let loading: Promise<void> | null = null;

/** Lowercase, no accents, only letters/digits separated by single spaces. */
export const normalize = (s: string): string =>
	s
		.normalize("NFKD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, " ")
		.trim();

export const itemKey = (type: string, raw: { uuid?: string; id?: number | string } | undefined): string =>
	`${type}:${raw?.uuid ?? raw?.id ?? ""}`;

const toItem = (type: HitType, raw: Raw, isOwn: boolean): LibItem | null => {
	const name = type === "ARTISTS" ? raw.name : raw.title;
	const id = type === "PLAYLISTS" ? raw.uuid : raw.id;
	if (!name || id === undefined) return null;
	const norm = normalize(name);
	const artists = (raw.artists ?? []).map((a) => a?.name ?? "").join(" ");
	return { type, raw, key: itemKey(type, raw), isOwn, norm, normFull: artists ? `${norm} ${normalize(artists)}` : norm };
};

/**
 * Pages through a v1 list endpoint. Max 5000 entries per list.
 * playlistsAndFavoritePlaylists rejects limit > 50 (no answer at all), the
 * favorites endpoints accept 100.
 */
async function pages<T>(size: number, url: (offset: number) => string, pick: (data: { items?: T[] }) => T[]): Promise<T[]> {
	const out: T[] = [];
	for (let offset = 0; offset < 5000; offset += size) {
		const data = await TidalApi.fetch<{ items?: T[] }>(url(offset));
		const got = pick(data ?? {});
		out.push(...got);
		if ((data?.items?.length ?? 0) < size) break;
	}
	return out;
}

const loadPlaylists = async (userId: string): Promise<LibItem[]> => {
	const list = await pages<{ playlist?: Raw }>(
		50,
		(o) => `https://desktop.tidal.com/v1/users/${userId}/playlistsAndFavoritePlaylists?limit=50&offset=${o}&${TidalApi.queryArgs()}`,
		(d) => d.items ?? [],
	);
	return list
		.map((it) => it.playlist && toItem("PLAYLISTS", it.playlist, String(it.playlist.creator?.id ?? "") === String(userId)))
		.filter((x): x is LibItem => !!x);
};

const FAV: Record<Exclude<HitType, "PLAYLISTS">, string> = { TRACKS: "tracks", ALBUMS: "albums", ARTISTS: "artists" };

const loadFavorites = async (userId: string, type: Exclude<HitType, "PLAYLISTS">): Promise<LibItem[]> => {
	const list = await pages<{ item?: Raw }>(
		100,
		(o) =>
			`https://desktop.tidal.com/v1/users/${userId}/favorites/${FAV[type]}?limit=100&offset=${o}&order=DATE&orderDirection=DESC&${TidalApi.queryArgs()}`,
		(d) => d.items ?? [],
	);
	return list.map((it) => it.item && toItem(type, it.item, false)).filter((x): x is LibItem => !!x);
};

const load = async (): Promise<void> => {
	const { userId } = await getCredentials();
	const parts = await Promise.allSettled([
		loadPlaylists(userId),
		loadFavorites(userId, "ARTISTS"),
		loadFavorites(userId, "ALBUMS"),
		loadFavorites(userId, "TRACKS"),
	]);
	const out: LibItem[] = [];
	for (const p of parts) {
		if (p.status === "fulfilled") out.push(...p.value);
		else trace.warn("Could not load part of the library:", p.reason);
	}
	// Only replace a working index with a non-empty one.
	if (out.length > 0 || items.length === 0) items = out;
	loadedAt = Date.now();
	const count = (t: HitType) => out.filter((i) => i.type === t).length;
	trace.log(`Indexed ${count("PLAYLISTS")} playlists, ${count("ARTISTS")} artists, ${count("ALBUMS")} albums, ${count("TRACKS")} tracks.`);
};

/** Reloads the library if it is older than maxAgeMs. Never throws. */
export const refresh = (maxAgeMs = 5 * 60_000): Promise<void> => {
	if (loading || Date.now() - loadedAt < maxAgeMs) return loading ?? Promise.resolve();
	loading = load()
		.catch((err) => trace.warn("Could not load library:", err))
		.finally(() => {
			loading = null;
		});
	return loading;
};

export const getLibrary = (): readonly LibItem[] => items;
