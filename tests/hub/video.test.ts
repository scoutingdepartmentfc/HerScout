// Run: node --test tests/hub/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { duplicateIds, fmtDuration, isoDuration, matchForVideo, parseChannelUrl, parseYoutubeFeed, scoreFromTitle, videoKind, type MatchRow } from "../../src/lib/hub/videoLogic.ts";

test("YouTube feed entries", () => {
  const xml = `<feed><entry><yt:videoId>abc123</yt:videoId><title>Real Madrid vs Madrid CFF (8-0) | Resumen</title><published>2026-12-08T21:00:00+00:00</published><media:thumbnail url="https://i.ytimg.com/vi/abc123/hqdefault.jpg" width="480"/></entry></feed>`;
  const [v] = parseYoutubeFeed(xml);
  assert.equal(v.youtubeId, "abc123");
  assert.equal(v.publishedAt, "2026-12-08T21:00:00.000Z");
});

test("kind by keywords in several languages; live streams are not highlights", () => {
  assert.equal(videoKind("REAL MADRID CF 8 - 0 MADRID CFF | RESUMEN Liga F Moeve"), "highlights");
  assert.equal(videoKind("J10 : OL Lyonnes – RC Strasbourg (5-2), le résumé"), "highlights");
  assert.equal(videoKind("FC Bayern München - TSG Hoffenheim | Highlights - Frauen-Bundesliga"), "highlights");
  assert.equal(videoKind("Häcken - Malmö | Höjdpunkter"), "highlights");
  assert.equal(videoKind("LIVE: Bristol City v Nottingham Forest | Barclays WSL 2"), "other");
  assert.equal(videoKind("J11 I Toulouse FC vs Paris SG en direct"), "other");
  assert.equal(videoKind("Rueda de prensa de Pere Romeu"), "press");
  assert.equal(videoKind("Post-match interview with Sonia Bompastor"), "interview");
  assert.deepEqual(scoreFromTitle("Real Madrid vs Madrid CFF (8-0) | Resumen"), [8, 0]);
  assert.equal(scoreFromTitle("Highlights Frauen-Bundesliga 2026/27"), null);
});

const m = (id: string, home: string, away: string, date: string, comp = "ligaF"): MatchRow => ({ id, competition_id: comp, home_team_id: home, away_team_id: away, match_date: date });

test("video → match: both clubs, within 3 days before the upload, leagues of the channel", () => {
  const matches = [m("m1", "rm", "cff", "2026-12-07T12:00:00Z"), m("m2", "rm", "cff", "2026-10-01T12:00:00Z"), m("m3", "fcb", "rm", "2026-12-07T12:00:00Z", "uwcl")];
  assert.equal(matchForVideo(new Set(["cff", "rm"]), "2026-12-08T21:00:00Z", matches)?.id, "m1");
  assert.equal(matchForVideo(new Set(["rm"]), "2026-12-08T21:00:00Z", matches), null);
  assert.equal(matchForVideo(new Set(["rm", "cff"]), "2026-12-12T21:00:00Z", matches), null); // > 3 days
  // mixed broadcaster assigned to Liga F: the UWCL game is not its league
  assert.equal(matchForVideo(new Set(["fcb", "rm"]), "2026-12-08T21:00:00Z", matches, new Set(["ligaF"])), null);
});

test("one video per match: highest-priority channel wins, interviews untouched", () => {
  const hide = duplicateIds([
    { id: "a", matchId: "m1", priority: 2, publishedAt: "2026-12-08T20:00:00Z", kind: "highlights" },
    { id: "b", matchId: "m1", priority: 1, publishedAt: "2026-12-08T22:00:00Z", kind: "highlights" },
    { id: "c", matchId: "m1", priority: 2, publishedAt: "2026-12-08T23:00:00Z", kind: "interview" },
    { id: "d", matchId: null, priority: 1, publishedAt: "2026-12-08T23:00:00Z", kind: "highlights" },
  ]);
  assert.deepEqual(Array.from(hide), ["a"]);
});

test("channel URLs and durations", () => {
  assert.deepEqual(parseChannelUrl("https://www.youtube.com/@ligaf_oficial"), { handle: "ligaf_oficial" });
  assert.deepEqual(parseChannelUrl("youtube.com/channel/UCvd-mSKHgcji8-N9asTFA2w/videos"), { channelId: "UCvd-mSKHgcji8-N9asTFA2w" });
  assert.equal(parseChannelUrl("not a url"), null);
  assert.equal(isoDuration("PT1H2M3S"), 3723);
  assert.equal(fmtDuration(253), "4:13");
  assert.equal(fmtDuration(3723), "1:02:03");
});
