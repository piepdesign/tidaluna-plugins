import { getCredentials, TidalApi } from "@luna/lib";

import { trace } from "./index.safe";

// The user's own and followed playlists as raw v1 objects. These have exactly
// the shape TIDAL's v1 search returns for playlists, so they can be dropped
// into search results and the native UI renders them like any other hit.

export type RawPlaylist = {
	uuid: string;
	title: string;
	creator?: { id?: number };
	[key: string]: unknown;
};

export type LibPlaylist = { raw: RawPlaylist; isOwn: boolean; norm: string };

let playlists: LibPlaylist[] = [];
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

const load = async (): Promise<void> => {
	const { userId } = await getCredentials();
	const out: LibPlaylist[] = [];
	for (let offset = 0; ; offset += 50) {
		const data = await TidalApi.fetch<{ items?: { playlist?: RawPlaylist }[] }>(
			`https://desktop.tidal.com/v1/users/${userId}/playlistsAndFavoritePlaylists?limit=50&offset=${offset}&${TidalApi.queryArgs()}`,
		);
		const items = data?.items ?? [];
		for (const it of items) {
			const pl = it.playlist;
			if (!pl?.uuid || !pl.title) continue;
			out.push({ raw: pl, isOwn: String(pl.creator?.id ?? "") === String(userId), norm: normalize(pl.title) });
		}
		if (items.length < 50) break;
	}
	playlists = out;
	loadedAt = Date.now();
	trace.log(`Indexed ${out.length} playlists.`);
};

/** Reloads the library if it is older than maxAgeMs. Never throws. */
export const refresh = (maxAgeMs = 60_000): Promise<void> => {
	if (loading || Date.now() - loadedAt < maxAgeMs) return loading ?? Promise.resolve();
	loading = load()
		.catch((err) => trace.warn("Could not load playlists:", err))
		.finally(() => {
			loading = null;
		});
	return loading;
};

export const getPlaylists = (): readonly LibPlaylist[] => playlists;
