import { getPlaylists, normalize, type LibPlaylist } from "./library";
import { settings } from "./Settings";

// Scores how well a playlist title fits the query. 0 = no match.
// exact 100 > title starts with query 80 > query is a whole word in the title 65
// > title contains query 45 > every query word appears somewhere 30.
// Own playlists get +5 so they win ties against followed ones.
const score = (title: string, query: string): number => {
	if (!query || !title) return 0;
	if (title === query) return 100;
	if (title.startsWith(query)) return 80;
	if (` ${title} `.includes(` ${query} `)) return 65;
	if (title.includes(query)) return 45;
	const words = query.split(" ");
	if (words.length > 1 && words.every((w) => title.includes(w))) return 30;
	// Same letters, ignoring spaces: "afro beats" finds "Afrobeats".
	if (title.replace(/ /g, "").includes(query.replace(/ /g, ""))) return 40;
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

/** A match is good enough to replace TIDAL's top hit. */
export const isTopHitWorthy = (m: Match | undefined): m is Match => !!m && m.score >= 65;
