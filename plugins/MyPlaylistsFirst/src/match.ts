import { getLibrary, normalize, type HitType, type LibItem } from "./library";
import { settings } from "./Settings";

// Scores how well a title fits the query. 0 = no match.
// exact 100 > exact without spaces 95 > starts with 80 (75 without spaces)
// > whole word 65 > contains 45 (40 without spaces) > every query word somewhere 30.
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
	if (t.includes(q)) return 40;
	return 0;
};

// Ties: own playlists > artists > albums > followed playlists > tracks.
const bonus = (i: LibItem): number =>
	i.type === "PLAYLISTS" ? (i.isOwn ? 5 : 2) : i.type === "ARTISTS" ? 4 : i.type === "ALBUMS" ? 3 : 1;

export type Match = { item: LibItem; score: number };

const enabled = (i: LibItem): boolean => {
	if (i.type === "PLAYLISTS") return i.isOwn || settings.includeFollowed;
	return settings.includeFavorites;
};

/** All library matches for the query, best first. */
export const findMatches = (rawQuery: string): Match[] => {
	const query = normalize(rawQuery);
	if (query.length < 2) return [];
	const words = query.split(" ");
	const out: Match[] = [];
	for (const item of getLibrary()) {
		if (!enabled(item)) continue;
		let s = score(item.norm, query);
		// "song artist" style queries: every word somewhere in title + artists.
		if (s === 0 && words.length > 1 && words.every((w) => item.normFull.includes(w))) s = 30;
		if (s > 0) out.push({ item, score: s + bonus(item) });
	}
	out.sort((a, b) => b.score - a.score || a.item.norm.length - b.item.norm.length);
	return out;
};

/** Matches of one type, capped. */
export const ofType = (matches: Match[], type: HitType, max = settings.maxPerList): Match[] =>
	matches.filter((m) => m.item.type === type).slice(0, max);

/** Matches good enough to lead "Top results" and the suggestion list. */
export const topMatches = (matches: Match[]): Match[] => matches.filter((m) => m.score >= 40).slice(0, settings.maxTop);
