import { getPlaylists, normalize, type LibPlaylist } from "./library";
import { settings } from "./Settings";

// Scores how well a playlist title fits the query. 0 = no match.
// exact 100 > exact without spaces 95 > starts with 80 (75 without spaces)
// > whole word 65 > contains 45 (40 without spaces) > every query word somewhere 30.
// Own playlists get +5 so they win ties against followed ones.
const score = (title: string, query: string): number => {
	if (!query || !title) return 0;
	if (title === query) return 100;
	// Same letters, ignoring spaces: "afrobeats" = "Afro Beats".
	const t = title.replace(/ /g, "");
	const q = query.replace(/ /g, "");
	if (t === q) return 95;
	if (title.startsWith(query)) return 80;
	if (t.startsWith(q)) return 75;
	if (` ${title} `.includes(` ${query} `)) return 65;
	if (title.includes(query)) return 45;
	const words = query.split(" ");
	if (words.length > 1 && words.every((w) => title.includes(w))) return 30;
	if (t.includes(q)) return 40;
	return 0;
};

export type Match = { pl: LibPlaylist; score: number };

export const findMatches = (rawQuery: string): Match[] => {
	const query = normalize(rawQuery);
	if (query.length < 2) return [];
	const out: Match[] = [];
	for (const pl of getPlaylists()) {
		if (!pl.isOwn && !settings.includeFollowed) continue;
		const s = score(pl.norm, query);
		if (s > 0) out.push({ pl, score: s + (pl.isOwn ? 5 : 0) });
	}
	out.sort((a, b) => b.score - a.score || a.pl.norm.length - b.pl.norm.length);
	return out.slice(0, settings.maxResults);
};

/** A match is good enough to lead TIDAL's top results. */
export const isTopHitWorthy = (m: Match): boolean => m.score >= 40;
