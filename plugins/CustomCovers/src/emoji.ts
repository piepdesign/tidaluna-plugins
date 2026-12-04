// Emoji cover generator. Pure, no TIDAL/DOM dependencies beyond a canvas, so it
// is trivially testable and shared by both the playlist and the folder path.
//
// Produces a square cover: a solid background color with one emoji centered on
// top, large. Output either as a data URL (for instant preview / localStorage
// folder covers) or as a Blob (for the TIDAL playlist cover upload).

import { trace, unloads } from "./index.safe";

export type EmojiCover = { emoji: string; bg: string };

/** Default rendition size. 640 is plenty for the largest playlist header. */
export const COVER_SIZE = 640;

// --- One emoji set on every OS ----------------------------------------------
//
// System emoji fonts differ per OS (Apple Color Emoji, Segoe UI Emoji, Noto), so
// the same cover looked different on Windows and macOS. We bundle-load Twemoji's
// COLR font (twemoji-colr-font, graphics CC-BY 4.0 by Twitter/X and contributors)
// and register it as "Twemoji Mozilla": that family is FIRST in emoji-picker-
// element's own default font stack, so the picker grid and our canvas render
// switch to the same glyphs without touching the picker's shadow DOM.
//
// Loaded from an ArrayBuffer (fetch -> FontFace) instead of a CSS url(): fetch
// goes through connect-src, which already works for the picker's emoji data, and
// an ArrayBuffer source is not subject to font-src. If anything fails we keep the
// system font stack, so covers still render.
const EMOJI_FONT_URL = "https://cdn.jsdelivr.net/npm/twemoji-colr-font@15.0.3/twemoji.woff2";
export const EMOJI_FONT_FAMILY = "Twemoji Mozilla";
const FONT_STACK = `"${EMOJI_FONT_FAMILY}", "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;

let fontPromise: Promise<boolean> | null = null;

/** Loads the shared emoji font once. Resolves true when it is ready to draw with. */
export function loadEmojiFont(): Promise<boolean> {
	fontPromise ??= (async () => {
		try {
			const res = await fetch(EMOJI_FONT_URL);
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const face = new FontFace(EMOJI_FONT_FAMILY, await res.arrayBuffer());
			await face.load();
			document.fonts.add(face);
			unloads.add(() => {
				document.fonts.delete(face);
			});
			return true;
		} catch (err) {
			trace.warn("Emoji font failed to load, falling back to the system emoji font.", err);
			fontPromise = null; // allow a retry on the next modal open
			return false;
		}
	})();
	return fontPromise;
}

/** Draws the cover into a fresh canvas and returns it. */
function draw(cover: EmojiCover, size: number): HTMLCanvasElement {
	const canvas = document.createElement("canvas");
	canvas.width = size;
	canvas.height = size;
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("2D canvas context unavailable");

	// Background fill.
	ctx.fillStyle = cover.bg;
	ctx.fillRect(0, 0, size, size);

	// Emoji, centered. Twemoji first (same look on every OS, see loadEmojiFont),
	// system color-emoji fonts only as fallback. textBaseline "middle" plus a tiny
	// downward nudge counters the fact that emoji glyphs sit slightly high.
	const emoji = cover.emoji.trim() || "🎵";
	ctx.font = `${Math.round(size * 0.6)}px ${FONT_STACK}`;
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.fillText(emoji, size / 2, size / 2 + size * 0.03);

	return canvas;
}

/** PNG data URL, e.g. for <img src> preview and folder covers in localStorage. */
export function renderEmojiDataUrl(cover: EmojiCover, size = COVER_SIZE): string {
	return draw(cover, size).toDataURL("image/png");
}

/** PNG Blob, e.g. for uploading as a TIDAL playlist cover. Waits for the emoji font. */
export async function renderEmojiBlob(cover: EmojiCover, size = COVER_SIZE): Promise<Blob> {
	await loadEmojiFont();
	return new Promise((resolve, reject) => {
		draw(cover, size).toBlob((blob) => (blob ? resolve(blob) : reject(new Error("toBlob failed"))), "image/png");
	});
}

/** Reads a user-picked image File into a square-ish data URL (no re-encoding). */
export function fileToDataUrl(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result));
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(file);
	});
}

/** Converts any data URL to a Blob (for the upload path when an image was picked). */
export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
	const res = await fetch(dataUrl);
	return res.blob();
}
