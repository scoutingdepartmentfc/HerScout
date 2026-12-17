# Sponda · The Hub — starting list of sources

Seed list so The Hub has content from day one. Everything here is editable in the app (News › Sources, Highlights › Channels).

**Status column:**
- ✅ = URL seen working during research (Dec 2026).
- 🔎 = name is right, but the exact feed URL or YouTube handle must be checked once before seeding (open it; for YouTube, resolve the @handle to its `UC…` channel ID with the Data API `channels.list?forHandle=`).

If a 🔎 item doesn't resolve, skip it. The user can add it later by pasting the URL.

---

## 1. News sources

| Name | Lang | Type | URL | Status | Notes |
|---|---|---|---|---|---|
| The Guardian — Women's football | EN | RSS | `https://www.theguardian.com/football/womensfootball/rss` | 🔎 | Standard Guardian section feed |
| She Kicks | EN | RSS | `https://shekicks.net/feed` | ✅ | Women's football magazine |
| BBC Sport — Women's football | EN | RSS | `https://feeds.bbci.co.uk/sport/football/womens/rss.xml` | 🔎 | |
| The Equalizer | EN | RSS | `https://equalizersoccer.com/feed` | 🔎 | NWSL + international |
| ESPN Soccer | EN | RSS | `https://www.espn.com/espn/rss/soccer/news` | ✅ | Mixed men/women → women-only filter applies |
| WSL Football (official) | EN | Scrape | `https://www.wslfootball.com/news` | 🔎 | Official WSL/WSL2 news |
| Liga F (official) | ES | Scrape | `https://ligaf.es` (noticias) | 🔎 | Use the Spanish site, not en.ligaf.es |
| **Soccerdonna** | **DE** | Scrape | `https://www.soccerdonna.de/de/` | 🔎 | See note below |
| FFF — Arkema Première Ligue | FR | Scrape | `https://www.fff.fr` (Arkema Première Ligue section) | 🔎 | Translate FR → EN |
| Relevo | ES | RSS/Scrape | fútbol femenino section | 🔎 | Spanish, no translation |
| L'Équipe | FR | RSS/Scrape | women's football section | 🔎 | Translate FR → EN |
| Marca | ES | RSS | fútbol femenino section | 🔎 | Spanish, no translation |
| AS | ES | RSS | fútbol femenino section | 🔎 | Spanish, no translation |
| Mundo Deportivo | ES | RSS | fútbol femenino section | 🔎 | Spanish, no translation |
| RFEF — Selección femenina | ES | Scrape | `https://rfef.es` (noticias selección femenina) | 🔎 | Call-ups; Spanish |

**Languages:** English and Spanish are shown as published. Everything else (DE, FR, SV, IT…) is translated to English.

**Soccerdonna:**
- The site has English pages (`soccerdonna.de/en/…`) for transfers and squads, but the news articles are mainly in German.
- Ingest the news page and translate titles and summaries DE → EN automatically, as for any non-English source.
- No public RSS feed was found, so it has to be read from the page. Do it politely: respect robots.txt, at most one request every 15 minutes.
- Sponda already uses Soccerdonna as a data source. Check that this news use fits the same terms; if in doubt, ask them.

---

## 2. YouTube channels for highlights (by league, in order of preference)

| League | # | Channel | Handle / URL | Status | Mixed? |
|---|---|---|---|---|---|
| Liga F | 1 | Liga F (official) | search "Liga F" on YouTube | 🔎 | No |
| Liga F | 2 | DAZN España | search "DAZN España" | 🔎 | Yes |
| WSL | 1 | Barclays WSL (official) | `@BarclaysWSL` | 🔎 | No |
| WSL | 2 | Sky Sports Football | `@SkySportsFootball` | 🔎 | Yes (off by default) |
| WSL 2 | 1 | Barclays WSL 2 (official) | search "Barclays WSL 2" | 🔎 | No |
| Arkema Première Ligue (D1A) | 1 | Arkema Première Ligue (FFF) | search "Arkema Première Ligue" | 🔎 | No |
| Arkema Première Ligue (D1A) | 2 | CANAL+ Sport | `@CanalplusSport` | ✅ | Yes |
| Damallsvenskan | 1 | OBOS Damallsvenskan | search "OBOS Damallsvenskan" | 🔎 | No |
| Serie A Femminile | 1 | Serie A Women (official) | search "Serie A Femminile" | 🔎 | No |
| Frauen-Bundesliga | 1 | DFB / Frauen-Bundesliga | search "Google Pixel Frauen-Bundesliga" | 🔎 | Mixed DFB channel |
| NWSL | 1 | NWSL (official) | `@NWSL` | 🔎 | No |
| UWCL | 1 | ESPN UK playlist "UWCL full highlights" | `PLjZUJPebuigwABKlrXzMfrKVKt0rxhA3G` | ✅ 17 Dec 2026 | No |
| UWCL | 2 | ESPN UK | `UCk8gzAOGprcGAFMWGzZ2zQw` | ✅ 17 Dec 2026 | Yes |

**Rules (spec §7):**
- Mixed channels only keep videos where both teams are clubs of the leagues assigned to that channel.
- If the same match is on two channels, only the one with the lower # is shown.
- Highlights rights change by season and country. Some official videos may be geo-blocked, so use the "Watch on YouTube ↗" fallback.
