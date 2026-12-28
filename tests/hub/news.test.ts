// Run: node --test tests/hub/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildAliasIndex,
  canonicalUrl,
  classifyTopic,
  isWomenText,
  isWomensItem,
  matchEntities,
  parseFeed,
  robotsAllows,
  cardDate,
  scrapeListing,
  shortSummary,
  stripByline,
  titleKey,
} from "../../src/lib/hub/newsLogic.ts";

test("RSS and Atom items; summary never longer than ~300 chars", () => {
  const long = "Frase uno muy larga. ".repeat(40);
  const rss = `<rss><channel><language>es</language><item><title><![CDATA[Pina decide el derbi]]></title><link>https://x.com/a?utm_source=rss</link>
    <description>&lt;p&gt;${long}&lt;/p&gt;</description><pubDate>Tue, 08 Dec 2026 20:00:00 +0100</pubDate><media:content url="https://x.com/i.jpg"/></item></channel></rss>`;
  const [it] = parseFeed(rss);
  assert.equal(it.title, "Pina decide el derbi");
  assert.equal(it.imageUrl, "https://x.com/i.jpg");
  assert.equal(it.publishedAt, "2026-12-08T19:00:00.000Z");
  assert.ok(it.summary!.length <= 301);
  assert.ok(!it.summary!.includes("<p>"));
  const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Hemp signs</title><link href="https://y.com/b"/><published>2026-12-08T10:00:00Z</published><summary>Short</summary></entry></feed>`;
  assert.equal(parseFeed(atom)[0].url, "https://y.com/b");
  assert.equal(shortSummary(null), null);
});

test("dedup keys: canonical URL and near-identical titles", () => {
  assert.equal(canonicalUrl("http://www.Marca.com/a/b/?utm_source=x&id=3#top"), "https://marca.com/a/b?id=3");
  assert.equal(titleKey("Claudia Pina decide el derbi catalán!"), titleKey("CLAUDIA PINA decide el derbi catalan"));
});

test("topics in English and Spanish; title counts more than summary", () => {
  assert.equal(classifyTopic("El Levante renueva a Paula Ferrer hasta 2029"), "contracts");
  assert.equal(classifyTopic("Chelsea complete Nyström signing from Hammarby"), "transfers");
  assert.equal(classifyTopic("Fiamma sufre una lesión ósea"), "injuries");
  assert.equal(classifyTopic("Moreau called up for France ahead of February window"), "national");
  assert.equal(classifyTopic("Kansas City sign Hershfelt through 2030", "She is back from a knee injury"), "contracts");
  assert.equal(classifyTopic("Liga F mantiene su proyecto estratégico"), "other");
  assert.equal(isWomenText("Arsenal Women beat Chelsea"), true);
  assert.equal(isWomenText("Pochettino after Man Utd draw"), false);
});

test("entity tagging: own club name wins, longer names consume shorter ones, club implies league", () => {
  const idx = buildAliasIndex([
    { type: "club", id: "rm", alias: "Real Madrid", clubId: "ligaF", exact: true },
    { type: "club", id: "rm2", alias: "Real Madrid", clubId: "segunda" },
    { type: "club", id: "rm2", alias: "Real Madrid II", clubId: "segunda", exact: true },
    { type: "player", id: "pina", alias: "Claudia Pina", clubId: "fcb" },
    { type: "player", id: "pina", alias: "Pina", clubId: "fcb" },
    { type: "club", id: "fcb", alias: "Barça", clubId: "ligaF" },
    { type: "club", id: "x", alias: "City" }, // too generic: ignored
  ]);
  const t1 = matchEntities("Goleada del Real Madrid en el derbi", idx);
  assert.deepEqual(t1.filter((t) => t.type === "club").map((t) => t.id), ["rm"]);
  assert.ok(t1.some((t) => t.type === "league" && t.id === "ligaF"));
  const t2 = matchEntities("Real Madrid II gana", idx);
  assert.deepEqual(t2.filter((t) => t.type === "club").map((t) => t.id), ["rm2"]);
  const t3 = matchEntities("Pina marca y el Barça gana", idx);
  assert.equal(t3.find((t) => t.id === "pina")!.confidence, 0.75); // surname + her club
  const t4 = matchEntities("Pina habla del Mundial", idx);
  assert.ok(t4.find((t) => t.id === "pina")!.confidence < 0.6); // surname alone: not used for filtering
  assert.equal(stripByline("Women’s World Cup draw: ideal group? | Sam Lewis"), "Women’s World Cup draw: ideal group?");
});

test("polite scraping: robots.txt and listing headlines only", () => {
  assert.equal(robotsAllows("User-agent: *\nDisallow: /assets/", "/news"), true);
  assert.equal(robotsAllows("User-agent: *\nDisallow: /", "/news"), false);
  assert.equal(robotsAllows("User-agent: SpondaNewsBot\nAllow: /news\nUser-agent: *\nDisallow: /", "/news"), true);
  assert.equal(robotsAllows("User-agent: *\nDisallow: /news\nAllow: /news/public", "/news/public/a"), true);
  const html = `<html><a href="/noticia/liga-f-vuelve"><img src="/i.jpg"><h3>Liga F vuelve para las dos últimas jornadas</h3></a>
    <a href="/noticias">Noticias</a><a href="https://other.com/noticia/x">Otro sitio con un titular largo</a>`;
  const items = scrapeListing(html, "https://ligaf.es/noticias", "/noticia/");
  assert.equal(items.length, 1);
  assert.equal(items[0].url, "https://ligaf.es/noticia/liga-f-vuelve");
  assert.equal(items[0].title, "Liga F vuelve para las dos últimas jornadas");
  assert.equal(items[0].imageUrl, "https://ligaf.es/i.jpg");
});

test("cardDate: datetime, numeric and written dates; none when absent", () => {
  assert.equal(cardDate('<time dateTime="2026-12-17T11:55:00Z">17/12/2026</time>'), "2026-12-17T11:55:00.000Z");
  assert.equal(cardDate("<span>13 DIC 2026</span>"), "2026-12-13T09:00:00.000Z");
  assert.equal(cardDate("<p>5 de marzo de 2026</p>"), "2026-03-05T09:00:00.000Z");
  assert.equal(cardDate("<p>17.12.2026</p>"), "2026-12-17T09:00:00.000Z");
  assert.equal(cardDate("<p>Cromos 2026/2027</p>"), null);
});

test("scrapeListing: reads the date printed next to the link in the same article", () => {
  const card = (slug: string, date: string) =>
    `<article><a href="/noticia/${slug}"><img src="/a.jpg"></a><h2><a href="/noticia/${slug}">Una noticia bastante larga ${slug}</a></h2>${date}</article>`;
  const items = scrapeListing(card("uno", "<span>13 DIC 2026</span>") + card("dos", "") + card("tres", "<span>11 DIC 2026</span>"), "https://ligaf.es/noticias", "/noticia/");
  assert.deepEqual(items.map((i) => i.publishedAt?.slice(0, 10) ?? null), ["2026-12-13", null, "2026-12-11"]);
});

test("The Hub is women's football only: AS general videos are out unless they are about women", () => {
  const as = (path: string, text: string, tags: any[] = [], mixed = false) => isWomensItem({ mixed, url: `https://as.com/futbol/${path}`, text, tags });
  assert.equal(as("videos/resumen-sevilla-racing-f202612-v/", "Resumen y goles del Sevilla FC vs. Real Racing Club"), false);
  assert.equal(as("videos/bellingham-f202612-v/", "Bellingham, profeta en su tierra", [{ type: "player", id: "x", confidence: 0.75 }]), false);
  assert.equal(as("videos/salma-f202612-v/", "¡Mamma mia, Salma Paralluelo!", [{ type: "player", id: "s", confidence: 0.9 }]), true);
  assert.equal(as("videos/gol-f202612-v/", "El golazo de la jugadora del año"), true);
  assert.equal(as("femenino/x-f202612-n/", "Histórica goleada al otro Madrid"), true);
  assert.equal(as("oficial-patri-2029-f202612-n/", "Oficial: Patri, 2029"), true);
  assert.equal(isWomensItem({ mixed: true, url: "https://espn.com/a", text: "Pochettino after Man Utd draw", tags: [] }), false);
});

test("an initial plus a surname is as weak as the surname: 'Atleti y Madrid' is not Y. Madrid", () => {
  const idx = buildAliasIndex([
    { type: "player", id: "ym", alias: "Y. Madrid", clubId: "puebla" },
    { type: "player", id: "sp", alias: "Salma Paralluelo", clubId: "barca" },
  ]);
  assert.ok(matchEntities("Atleti y Madrid buscan en Galicia", idx).every((t) => t.confidence < 0.6));
  assert.equal(matchEntities("Golazo de Salma Paralluelo", idx)[0].confidence, 0.9);
});
