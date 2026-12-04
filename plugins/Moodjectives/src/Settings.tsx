import React, { useCallback, useState } from "react";
import { LunaSettings, LunaTextSetting } from "@luna/ui";

const KEY = "moodjectives:lastfm-key";

/** Module-wide, synchronously readable settings (used by index.ts). */
export const settings = {
	lastFmKey: localStorage.getItem(KEY) ?? "",
};

const listeners = new Set<() => void>();
/** index.ts registers a refresh here so a new key takes effect immediately. */
export const onSettingsChange = (cb: () => void): void => {
	listeners.add(cb);
};

// LunaTextSetting's onChange may hand us an event or a raw string depending on
// the build — normalise both.
const readValue = (e: unknown): string => {
	if (typeof e === "string") return e;
	const target = (e as { target?: { value?: string } })?.target;
	return target?.value ?? "";
};

export const Settings = () => {
	const [key, setKey] = useState(settings.lastFmKey);

	const onChange = useCallback((e: unknown) => {
		const value = readValue(e).trim();
		settings.lastFmKey = value;
		setKey(value);
		localStorage.setItem(KEY, value);
		listeners.forEach((cb) => cb());
	}, []);

	return (
		<LunaSettings>
			<LunaTextSetting
				title="Last.fm API key"
				desc="Optional. Genres come from MusicBrainz by default (free, no key; the first naming of each mix takes a moment because MusicBrainz allows one request per second). Last.fm now requires a Pro subscription for its API: only paste a key here if yours has Pro."
				value={key}
				onChange={onChange}
			/>
		</LunaSettings>
	);
};
