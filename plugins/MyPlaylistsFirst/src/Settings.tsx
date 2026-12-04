import React, { useState } from "react";
import { LunaSettings, LunaSwitchSetting } from "@luna/ui";

const K_FOLLOWED = "my-playlists-first:include-followed";
const K_TOPHIT = "my-playlists-first:replace-top-hit";

/** Module-wide, synchronously readable settings. */
export const settings = {
	includeFollowed: localStorage.getItem(K_FOLLOWED) !== "false",
	replaceTopHit: localStorage.getItem(K_TOPHIT) !== "false",
	maxResults: 5,
};

export const Settings = () => {
	const [followed, setFollowed] = useState(settings.includeFollowed);
	const [topHit, setTopHit] = useState(settings.replaceTopHit);
	return (
		<LunaSettings>
			<LunaSwitchSetting
				title="Make my playlist the top result"
				desc="If one of your playlists matches the search well, it replaces TIDAL's top result."
				checked={topHit}
				onChange={(_: unknown, checked: boolean) => {
					settings.replaceTopHit = checked;
					localStorage.setItem(K_TOPHIT, String(checked));
					setTopHit(checked);
				}}
			/>
			<LunaSwitchSetting
				title="Include playlists I follow"
				desc="Also prefer playlists by others that you saved to your collection."
				checked={followed}
				onChange={(_: unknown, checked: boolean) => {
					settings.includeFollowed = checked;
					localStorage.setItem(K_FOLLOWED, String(checked));
					setFollowed(checked);
				}}
			/>
		</LunaSettings>
	);
};
