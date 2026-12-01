// 登録日まで入れた判定を、少数の見本で確かめる（ネットにつなぐ）。
//   node scripts/check-age.ts <JPCERT の月の CSV> <Tranco ドメイン単位の top-1m.csv> [件数 40]
// 偽サイト側は「報告された日」時点、普通のサイト側（10万位より下の全体と .jp）は今日時点で判定する。
// data/ の一覧（JPCERT 照合・よく使われているドメイン）も使うので、safelink フォルダで動かす。

import { readFileSync } from "node:fs";
import { parse } from "tldts";
import { analyzeTarget, type Level } from "../lib/analyze.ts";
import { lists } from "../lib/server/data.ts";
import { registeredOn } from "../lib/server/registration.ts";

const [phishCsv, trancoDomains, nArg = "40"] = process.argv.slice(2);
const n = Number(nArg);
const DAY = 86400000;

const phish = new Map<string, { url: string; date: string }>();
for (const line of readFileSync(phishCsv, "utf8").split(/\r?\n/).slice(1)) {
  const date = line.slice(0, line.indexOf(","));
  const url = line.slice(line.indexOf(",") + 1, line.lastIndexOf(","));
  try {
    const domain = parse(new URL(url).hostname).domain;
    if (domain && !phish.has(domain)) phish.set(domain, { url, date });
  } catch {
    /* 読めない行は飛ばす */
  }
}

const shuffle = <T,>(xs: T[]) => xs.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
const lower = readFileSync(trancoDomains, "utf8").split(/\r?\n/).map((l) => l.slice(l.indexOf(",") + 1)).filter(Boolean).slice(100000);
const today = new Date();

const { popular } = await lists();

type Sample = { url: string; at: Date };

async function judge(name: string, samples: Sample[]) {
  const counts: Record<Level, number> = { danger: 0, warning: 0, unknown: 0, known: 0 };
  const ages: number[] = [];
  const flagged: string[] = [];
  for (const { url, at } of samples) {
    const host = new URL(url).hostname;
    const domain = parse(host).domain ?? "";
    const registered = await registeredOn(domain);
    if (registered) ages.push(Math.floor((at.getTime() - Date.parse(registered)) / DAY));
    // 一覧との照合は入れない（偽サイト側は答えそのものになるため）。形と登録日だけで見る
    const level = analyzeTarget({ kind: "URL", value: url }, { registered, now: at, popular: popular(host) }).level;
    counts[level]++;
    if (level === "danger" || level === "warning") flagged.push(`${host}(${level})`);
  }
  const under = (d: number) => ages.filter((a) => a < d).length;
  console.log(`${name}: ${samples.length}件 / 登録日が分かった ${ages.length}件（30日未満 ${under(30)}・1年未満 ${under(365)}）`);
  console.log(`  判定: 危険 ${counts.danger} / 注意 ${counts.warning} / 判断材料なし ${counts.unknown} / 公式 ${counts.known}`);
  if (process.env.SHOW) console.log(`  注意以上: ${flagged.join("  ")}`);
}

await judge("偽サイト（報告日時点）", shuffle([...phish.values()]).slice(0, n).map((p) => ({ url: p.url, at: new Date(p.date) })));
await judge("普通のサイト（10万位より下）", shuffle(lower.filter((d) => !d.endsWith(".jp"))).slice(0, n).map((d) => ({ url: `https://${d}/`, at: today })));
await judge("普通のサイト（10万位より下の .jp）", shuffle(lower.filter((d) => d.endsWith(".jp"))).slice(0, n).map((d) => ({ url: `https://${d}/`, at: today })));
