// Run: node --test tests/lab/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addKeyword,
  buildDictionary,
  complete,
  draftToQuestion,
  dynamicKeywords,
  effective,
  fragmentAt,
  parse,
  passesAsked,
  removeMatches,
  standOutFilter,
  replaceMatch,
  summary,
  toDraft,
} from "../../src/components/lab/askKeywords.ts";


const dict = buildDictionary(
  dynamicKeywords({ leagues: ["Liga F", "Frauen Bundesliga"], countries: ["Spain", "Germany"], clubs: ["FC Barcelona", "Badalona"], nationalities: ["Spain", "Mexico"] })
);
const ids = (t: string) => effective(parse(t, dict)).map((m) => m.kw.id);

test("the mock-up sentence", () => {
  const t = "young midfielders who score a lot, in top leagues, contract ending";
  assert.deepEqual(ids(t), ["young", "mf", "scores", "top_leagues", "contract_ending"]);
  const d = toDraft(parse(t, dict));
  assert.equal(d.ageMax, 22);
  assert.deepEqual(d.positions, ["Medios", "Mediapuntas"]);
  assert.deepEqual(d.levels, ["L1"]);
  assert.equal(d.contractMonths, 12);
  assert.equal(
    summary(d),
    "Midfielders under 23, who stand out in goals, in L1 leagues, with a contract ending within 12 months."
  );
});

test("Spanish synonyms and accents", () => {
  assert.deepEqual(ids("extremas zurdas jóvenes de México en Liga F"), ["w", "left", "young", "nat:Mexico", "league:Liga F"]);
  assert.deepEqual(ids("porteras sub 21 agentes libres"), ["gk", "under:21", "free_agent"]);
});

test("unknown words are ignored, longest phrase wins, last one-value keyword wins", () => {
  assert.deepEqual(ids("brilliant goalscorers"), ["scores"]);
  assert.deepEqual(ids("good passers"), ["passer"]);
  assert.deepEqual(ids("young experienced strikers"), ["experienced", "st"]);
  assert.deepEqual(ids("goodness"), []);
});

test("numbers: ages and minutes", () => {
  const d = toDraft(parse("over 27 wingers with 900+ minutes", dict));
  assert.equal(d.ageMin, 28);
  assert.equal(d.minMinutes, 900);
  assert.equal(draftToQuestion(d, "").minMinutes, 900);
  assert.equal(draftToQuestion(toDraft(parse("wingers", dict)), "").minMinutes, 450);
});

test("pills rewrite the text", () => {
  const t = "young wingers, cheap";
  const ms = parse(t, dict);
  assert.equal(removeMatches(t, ms.filter((m) => m.kw.id === "cheap")), "young wingers");
  assert.equal(removeMatches(t, ms.filter((m) => m.kw.id === "young")), "wingers, cheap");
  assert.equal(replaceMatch(t, ms[0], dict.byId.get("u19")!), "under 19 wingers, cheap");
  assert.equal(addKeyword(t, dict.byId.get("top_leagues")!), "young wingers, cheap, top leagues");
  assert.equal(addKeyword("", dict.byId.get("gk")!), "goalkeepers");
});

test("autocomplete", () => {
  const t = "young midfielders fre";
  const frag = fragmentAt(t, t.length, parse(t, dict));
  assert.equal(frag?.text, "fre");
  const got = complete(frag!.text, dict).map((k) => k.id);
  assert.deepEqual(got.slice(0, 2), ["free_agent", "free_next_window"]);
  assert.equal(fragmentAt("young", 5, parse("young", dict)), null);
});

// ── answer(): the new filters ──
const P = (id: string, o: Record<string, any>) => ({
  id,
  name: id,
  teamName: o.team || "X",
  compId: o.comp || "c1",
  compName: o.compName || "Liga F",
  compCountry: "Spain",
  compTier: o.tier || "L1",
  compWindow: null,
  clubTier: null,
  grupo: o.grupo || "Extremos",
  position: "",
  minutes: o.minutes ?? 1000,
  age: o.age ?? 25,
  ovr: o.ovr ?? 70,
  ovrLeague: o.ovr ?? 70,
  ovrText: String(o.ovr ?? 70),
  ovrWorld: null,
  country: o.country || "Spain",
  contractUntil: o.contract ?? null,
  marketValue: o.value ?? null,
  last5: o.last5,
  row: { preferredFoot: o.foot, notaWorld: o.world },
  v: { "@ovr": o.ovr ?? 70, of_goles_p90: o.goals ?? 0.1, of_xG_p90: o.xg ?? 0.1 },
});

test("answer filters: foot, score, level, value, stands out", () => {
  const data: any[] = [];
  for (let i = 0; i < 20; i++) data.push(P(`w${i}`, { goals: i / 20, xg: i / 20, ovr: 60 + i, foot: i % 2 ? "left" : "right", value: i * 10_000 }));
  data.push(P("l2", { tier: "L2", ovr: 95 }));
  const run = (t: string) => {
    const q = draftToQuestion(toDraft(parse(t, dict)), t);
    const so = q.standsOut?.length ? standOutFilter(q.standsOut, data, 450) : () => true;
    return data.filter((p) => (!q.positions || q.positions.includes(p.grupo)) && passesAsked(q, p) && so(p)).map((p) => p.id);
  };
  assert.deepEqual(run("left-footed wingers"), ["w1", "w3", "w5", "w7", "w9", "w11", "w13", "w15", "w17", "w19"]);
  assert.deepEqual(run("very good wingers"), ["w0", "w1", "w2", "w3", "w4", "w5", "w6", "w7", "w8", "w9", "w10", "w11", "w12", "w13", "w14", "w15", "w16", "w17", "w18", "w19"].filter((id) => {
    const o = 60 + Number(id.slice(1));
    return o >= 80 && o <= 89;
  }));
  assert.deepEqual(run("elite wingers in top leagues"), []);
  assert.deepEqual(run("elite wingers"), ["l2"]);
  assert.deepEqual(run("cheap wingers"), ["w1", "w2", "w3", "w4", "w5", "w6", "w7", "w8", "w9"]);
  // w15 is exactly percentile 80 (100·i/(n−1) with 21 players): top 20 % includes it
  assert.deepEqual(run("wingers who score a lot"), ["w15", "w16", "w17", "w18", "w19"]);
});

test("bargain is its own keyword, next to a contract one", () => {
  const q = draftToQuestion(toDraft(parse("young wingers gangas contract ending", dict)), "");
  assert.equal(q.bargain, true);
  assert.equal(q.maxValue, undefined);
  assert.equal(q.contractMonths, 12);
});
