// 判定の当たりと誤りを数える。
//   node scripts/measure.ts <JPCERT の phishurl-list のフォルダ> <Tranco top-1m.csv（ドメイン単位）> <Tranco top-1m.csv（サブドメイン込み）> [試す月 202609]
//
// 偽サイト側: 試す月の一覧を判定する。JPCERT 照合の効き目は、試す月より前の11か月で作った一覧で測る（試す月の答えは使わない）。
// 普通のサイト側: 「よく使われているドメイン」として上位10万件を使うので、それとは別の 10万位より下のサイトで誤りを数える。

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parse } from "tldts";
import { analyzeTarget, type Context, type Level } from "../lib/analyze.ts";
import { buildIndex, findReported, parseCsv } from "../lib/reported.ts";

const [jpcertDir, trancoDomains, trancoHosts, testMonth = "202609"] = process.argv.slice(2);
if (!jpcertDir || !trancoDomains || !trancoHosts) {
  console.error("使い方: node scripts/measure.ts <phishurl-list のフォルダ> <ドメイン単位の top-1m.csv> <サブドメイン込みの top-1m.csv> [202609]");
  process.exit(1);
}

function monthFiles() {
  const files: { ym: string; path: string }[] = [];
  for (const year of readdirSync(jpcertDir).filter((n) => /^\d{4}$/.test(n))) {
    for (const name of readdirSync(join(jpcertDir, year))) {
      const m = name.match(/^(\d{6})\.csv$/);
      if (m) files.push({ ym: m[1], path: join(jpcertDir, year, name) });
    }
  }
  return files.sort((a, b) => a.ym.localeCompare(b.ym));
}

const readList = (path: string) => readFileSync(path, "utf8").split(/\r?\n/).map((line) => line.slice(line.indexOf(",") + 1)).filter(Boolean);

const label = (ym: string) => `${ym.slice(0, 4)}-${ym.slice(4)}`;
const files = monthFiles();
const testIndex = files.findIndex((f) => f.ym === testMonth);
if (testIndex === -1) throw new Error(`${testMonth} の一覧がありません`);

const testRows = parseCsv(readFileSync(files[testIndex].path, "utf8"), label(testMonth));
const pastRows = files.slice(Math.max(0, testIndex - 11), testIndex).flatMap((f) => parseCsv(readFileSync(f.path, "utf8"), label(f.ym)));

const domainsRanked = readList(trancoDomains);
const popular = new Set(domainsRanked.slice(0, 100000));
const isPopular = (host: string) => popular.has(parse(host).domain ?? "");

function tally(levels: Level[]) {
  const counts: Record<Level, number> = { danger: 0, warning: 0, unknown: 0, known: 0 };
  for (const l of levels) counts[l]++;
  const pct = (n: number) => `${((n / levels.length) * 100).toFixed(1)}%`;
  return `${levels.length}件  危険 ${counts.danger} (${pct(counts.danger)})  注意 ${counts.warning} (${pct(counts.warning)})  判断材料なし ${counts.unknown} (${pct(counts.unknown)})  公式 ${counts.known} (${pct(counts.known)})`;
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

// 偽サイト側
const index = buildIndex(pastRows, popular);
let hostHit = 0;
let domainHit = 0;
const shapeOnly: Level[] = [];
const withList: Level[] = [];
const missedByBrand = new Map<string, number>();
for (const r of testRows) {
  const host = hostOf(r.url);
  const base: Context = { popular: host ? isPopular(host) : false };
  const level = analyzeTarget({ kind: "URL", value: r.url }, base).level;
  shapeOnly.push(level);
  const reported = host ? findReported(index, host) : undefined;
  if (reported?.match === "host") hostHit++;
  if (reported?.match === "domain") domainHit++;
  withList.push(analyzeTarget({ kind: "URL", value: r.url }, { ...base, reported }).level);
}
console.log(`偽サイト ${label(testMonth)}（文字の形だけ）: ${tally(shapeOnly)}`);
console.log(`    当たった理由: ${reasonsOf(testRows.map((r) => analyzeTarget({ kind: "URL", value: r.url }, { popular: isPopular(hostOf(r.url)) })))}`);
console.log(`  前の11か月の一覧との照合: ホスト名一致 ${hostHit}件、同じドメイン ${domainHit}件（全${testRows.length}件）`);
console.log(`  照合も入れた判定: ${tally(withList)}`);
void missedByBrand;

function reasonsOf(results: ReturnType<typeof analyzeTarget>[]) {
  const reasons = new Map<string, number>();
  for (const r of results) {
    if (r.level !== "danger" && r.level !== "warning") continue;
    for (const f of r.findings) if (f.level !== "info") { const k = f.title.replace(/「.*?」/g, "「…」"); reasons.set(k, (reasons.get(k) ?? 0) + 1); }
  }
  return [...reasons].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([t, n]) => `${t} ${n}`).join(" / ");
}

// 普通のサイト側
const randomSamples: string[] = [];
function legit(hosts: string[], name: string) {
  const flagged: string[] = [];
  const reasons = new Map<string, number>();
  const levels = hosts.map((h) => {
    const r = analyzeTarget({ kind: "URL", value: `https://${h}/` }, { popular: isPopular(h) });
    if (r.level === "danger" || r.level === "warning") {
      for (const f of r.findings) if (f.level !== "info") reasons.set(f.title.replace(/「.*?」/g, "「…」"), (reasons.get(f.title.replace(/「.*?」/g, "「…」")) ?? 0) + 1);
    }
    const rnd = r.findings.find((f) => f.title.startsWith("でたらめ"));
    if (rnd && randomSamples.length < 40 && Math.random() < 0.05) randomSamples.push(h);
    if (r.level === "danger") flagged.push(`${h}  ← ${r.findings.filter((f) => f.level === "danger").map((f) => f.title).join(" / ")}`);
    return r.level;
  });
  console.log(`普通のサイト ${name}: ${tally(levels)}`);
  console.log(`    注意・危険の理由: ${[...reasons].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([t, n]) => `${t} ${n}`).join(" / ")}`);
  if (process.env.SHOW) console.log(flagged.slice(0, Number(process.env.SHOW)).map((s) => `    ${s}`).join("\n"));
}

// 10万位より下のドメインに属するホストを、全体から偏りなく5万件
const lowerHosts = readList(trancoHosts).filter((h) => !isPopular(h));
const step = Math.max(1, Math.floor(lowerHosts.length / 50000));
legit(lowerHosts.filter((_, i) => i % step === 0).slice(0, 50000), "10万位より下から5万件");
legit(lowerHosts.filter((h) => h.endsWith(".jp")), "10万位より下の .jp 全部");
if (process.env.SHOW) console.log("でたらめ判定の例（普通のサイト）:", randomSamples.join("  "));
