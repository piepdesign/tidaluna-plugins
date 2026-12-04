# Moodjectives

Renames TIDAL's auto-generated personal mixes with Spotify-daylist-style mood names. Instead of "My Mix 1", "My Mix 2" … each mix gets a name like **lowkey influential haze** — two adjectives and a noun, all lower case, built from the genres of the artists actually in that mix. "My Daily Discovery" is left untouched.

The names appear everywhere the mix shows up: the home tiles, the sidebar, the mix page, and the now-playing bar. They update as a mix's content changes, and they're deterministic (the same content always gives the same name — never random).

## Setup

None needed. Artist genres come from [MusicBrainz](https://musicbrainz.org/), free and without a key. MusicBrainz allows about one request per second, so the very first naming of your mixes takes a little while (up to a minute for all of them). Results are cached for 30 days, after that it's instant. If MusicBrainz knows nothing about a mix's artists, the mix stays "My Mix N" rather than getting invented words.

**Last.fm (optional, Pro only):** Since late 2026 Last.fm's API answers free keys with "Pro Required". If your Last.fm account has Pro, paste its API key under Settings → Plugins → Moodjectives. A key without Pro is detected and skipped automatically.
## How it works

For every mix, the plugin reads its current tracks, looks up the artists' genres on MusicBrainz, maps each genre to mood "flavors" (energetic, dreamy, danceable, dark, warm …), and picks words from the two strongest flavors. Because it works off flavors rather than a fixed genre list, it fits any taste — common or niche.

The rename is display-only: TIDAL's personal mixes are algorithmic and can't be renamed on the server, so Moodjectives overrides the shown title. Disable the plugin and the original "My Mix N" titles return.
