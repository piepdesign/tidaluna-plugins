import React, { useState } from "react";
import { LunaSettings, LunaSwitchSetting } from "@luna/ui";

const K_FOLLOWED = "my-playlists-first:include-followed";
const K_TOPHIT = "my-playlists-first:replace-top-hit";
const K_FAV = "my-playlists-first:include-favorites";

/** Module-wide, synchronously readable settings. */
export const settings = {
	includeFollowed: localStorage.getItem(K_FOLLOWED) !== "false",
	replaceTopHit: localStorage.getItem(K_TOPHIT) !== "false",
	includeFavorites: localStorage.getItem(K_FAV) !== "false",
	/** library hits put first in each result list (tracks, albums, …) */
	maxPerList: 5,
	/** library hits put first in "Top results" and the suggestion list */
	maxTop: 5,
};

const Switch = ({ k, field, title, desc }: { k: string; field: "includeFollowed" | "replaceTopHit" | "includeFavorites"; title: string; desc: string }) => {
	const [on, setOn] = useState(settings[field]);
	return (
		<LunaSwitchSetting
			title={title}
			desc={desc}
			checked={on}
			onChange={(_: unknown, checked: boolean) => {
				settings[field] = checked;
				localStorage.setItem(k, String(checked));
				setOn(checked);
			}}
		/>
	);
};

export const Settings = () => (
	<LunaSettings>
		<Switch
			k={K_TOPHIT}
			field="replaceTopHit"
			title="Lead top results and suggestions"
			desc="Matches from your library come first in Top results and in the suggestions while you type."
		/>
		<Switch
			k={K_FAV}
			field="includeFavorites"
			title="Include saved tracks, albums and artists"
			desc="Not only your playlists, also everything you saved to My Collection."
		/>
		<Switch k={K_FOLLOWED} field="includeFollowed" title="Include playlists I follow" desc="Also prefer playlists by others that you saved." />
	</LunaSettings>
);
