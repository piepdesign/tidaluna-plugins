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

// --- Apple emojis on every OS ------------------------------------------------
//
// System emoji fonts differ per OS (Apple Color Emoji, Segoe UI Emoji, Noto), so
// the same cover looked different on Windows and macOS. We use Apple's emoji
// artwork everywhere, as PNGs from iamcal/emoji-data via jsDelivr (CORS open):
//  - covers: the 160 px renditions, the same resolution Apple Color Emoji itself
//    stores, so a cover made on Windows matches one made on a Mac
//  - picker grid: the 64 px renditions as CSS backgrounds (appleizePicker)
// Apple's emoji artwork is licensed for Apple platforms only; this is a private
// project decision (Fynn, 2026-12-04). TIDAL's CSP has no img-src/connect-src,
// so loading these works; font-src is locked to data:, hence images, not a font.
//
// File names are the code points in lower-case hex (at least 4 digits, so
// keycaps are "0031-fe0f-20e3") joined by "-". Most files
// keep U+FE0F (variation selector) but some don't, so we try both spellings.
const COVER_BASE = "https://cdn.jsdelivr.net/gh/iamcal/emoji-data@v16.0.0/img-apple-160/";
const PICKER_BASE = "https://cdn.jsdelivr.net/npm/emoji-datasource-apple@16.0.0/img/apple/64/";
const SYSTEM_STACK = `"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;

/** Candidate file names for an emoji, most likely first. */
function fileNames(emoji: string): string[] {
	const cps = [...emoji].map((c) => c.codePointAt(0)!.toString(16).padStart(4, "0"));
	const full = cps.join("-");
	const bare = cps.filter((c) => c !== "fe0f").join("-");
	return full === bare ? [full] : [full, bare];
}

const bitmaps = new Map<string, ImageBitmap | null>();
const pending = new Map<string, Promise<boolean>>();

/** True once loadAppleEmoji has settled for this emoji (artwork or none). */
export const appleEmojiKnown = (emoji: string): boolean => bitmaps.has(emoji.trim() || "🎵");

/** Loads the Apple artwork for one emoji. Resolves true once it can be drawn. */
export function loadAppleEmoji(raw: string): Promise<boolean> {
	const emoji = raw.trim() || "🎵";
	if (bitmaps.has(emoji)) return Promise.resolve(bitmaps.get(emoji) !== null);
	let p = pending.get(emoji);
	if (!p) {
		p = (async () => {
			for (const name of fileNames(emoji)) {
				try {
					const res = await fetch(`${COVER_BASE}${name}.png`);
					if (!res.ok) continue;
					bitmaps.set(emoji, await createImageBitmap(await res.blob()));
					return true;
				} catch (err) {
					trace.warn(`Apple emoji ${name} failed to load.`, err);
					pending.delete(emoji); // network trouble: allow a retry later
					return false;
				}
			}
			bitmaps.set(emoji, null); // no Apple artwork: system font from now on
			return false;
		})().finally(() => pending.delete(emoji));
		pending.set(emoji, p);
	}
	return p;
}

/**
 * Shows Apple artwork in the emoji-picker-element grid: each emoji button keeps
 * its text (search, a11y, the picker's own logic) but paints it transparent over
 * a background image. Both file-name spellings are layered, a missing one is
 * simply skipped by the browser. Re-applied on every picker re-render.
 */
export function appleizePicker(root: ShadowRoot): void {
	const style = document.createElement("style");
	style.textContent =
		// !important: the picker's hover/active rules use the `background`
		// shorthand, which would wipe the image and leave only the grey circle.
		// Its hover colour still shows through as background-color.
		".emoji[data-cc-apple]{color:transparent!important;background-image:var(--cc-apple)!important;" +
		"background-size:var(--emoji-size)!important;background-position:center!important;background-repeat:no-repeat!important}" +
		".nav-emoji.emoji[data-cc-apple]{background-size:var(--category-emoji-size)!important}";
	root.appendChild(style);
	const apply = (): void => {
		for (const el of root.querySelectorAll<HTMLElement>(".emoji:not(.custom-emoji)")) {
			if (el.children.length) continue;
			const text = (el.textContent ?? "").trim();
			if (!text || el.dataset.ccApple === text) continue;
			el.dataset.ccApple = text;
			el.style.setProperty("--cc-apple", fileNames(text).map((n) => `url("${PICKER_BASE}${n}.png")`).join(","));
		}
	};
	let queued = false;
	const mo = new MutationObserver(() => {
		if (queued) return;
		queued = true;
		requestAnimationFrame(() => {
			queued = false;
			apply();
		});
	});
	mo.observe(root, { childList: true, subtree: true, characterData: true });
	unloads.add(() => mo.disconnect());
	apply();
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

	// Emoji, centered. Apple artwork when loaded (see loadAppleEmoji), otherwise
	// the system emoji font. For the font, textBaseline "middle" plus a tiny
	// downward nudge counters the fact that emoji glyphs sit slightly high.
	const emoji = cover.emoji.trim() || "🎵";
	const bitmap = bitmaps.get(emoji);
	if (bitmap) {
		const edge = Math.round(size * 0.6);
		ctx.imageSmoothingEnabled = true;
		ctx.imageSmoothingQuality = "high";
		ctx.drawImage(bitmap, (size - edge) / 2, (size - edge) / 2, edge, edge);
	} else {
		ctx.font = `${Math.round(size * 0.6)}px ${SYSTEM_STACK}`;
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.fillText(emoji, size / 2, size / 2 + size * 0.03);
	}

	return canvas;
}
/** PNG data URL, e.g. for <img src> preview and folder covers in localStorage. */
export function renderEmojiDataUrl(cover: EmojiCover, size = COVER_SIZE): string {
	return draw(cover, size).toDataURL("image/png");
}

/** PNG Blob, e.g. for uploading as a TIDAL playlist cover. Waits for the Apple artwork. */
export async function renderEmojiBlob(cover: EmojiCover, size = COVER_SIZE): Promise<Blob> {
	await loadAppleEmoji(cover.emoji.trim() || "🎵");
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
