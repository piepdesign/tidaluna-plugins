# Tidal Genres

See what genres you're listening to, right in TIDAL. A TidaLuna port of
[better-spotify-genres](https://github.com/Vexcited/better-spotify-genres).

The current track's genres appear in the player bar, below the artist. Click a
genre to open its TIDAL genre page (or, for genres without a dedicated page, to
search TIDAL for it).

## Install

Install via the TidaLuna plugin store, or drop this plugin into your TidaLuna
plugins folder and enable it in the Luna settings.

## Setup

None needed. Genres come from [MusicBrainz](https://musicbrainz.org/), free and
without a key. MusicBrainz allows about one request per second, so a track you
haven't played before can take a second or two; known tracks are cached.

**Last.fm (optional, Pro only):** Since late 2026 Last.fm's API answers free
keys with "Pro Required". If your Last.fm account has Pro, paste its API key
under **Settings → Plugins → Tidal Genres**. A key without Pro is detected and
skipped automatically.
## Notes

- Up to five genres are shown per track. Genre tags come from a curated list, so
  noise like fan tags or place names is filtered out.
- Not every genre has a dedicated TIDAL page. Those fall back to a search.
- Some tracks simply have no genre data in either source; nothing is shown then.

## Credits

- Original: [Vexcited/better-spotify-genres](https://github.com/Vexcited/better-spotify-genres)
- Genre data: [Last.fm](https://www.last.fm/) and [MusicBrainz](https://musicbrainz.org/)
