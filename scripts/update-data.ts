// data/jpcert.json と data/popular.json を作り直す。
//   node scripts/update-data.ts <JPCERT の phishurl-list のフォルダ> <Tranco のドメイン単位 top-1m.csv>
// 取り方:
//   git clone --depth 1 https://github.com/JPCERTCC/phishurl-list <フォルダ>
//   https://tranco-list.eu/top-1m.csv.zip を展開
// JPCERT の一覧は直近12か月ぶんだけ使う（偽サイトは入れ替わりが早く、古いものは効かない）。

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildIndex, parseCsv } from "../lib/reported.ts";

const [jpcertDir, trancoDomains] = process.argv.slice(2);
if (!jpcertDir || !trancoDomains) {
  console.error("使い方: node scripts/update-data.ts <phishurl-list のフォルダ> <top-1m.csv>");
  process.exit(1);
}

const months: { ym: string; path: string }[] = [];
for (const year of readdirSync(jpcertDir).filter((n) => /^\d{4}$/.test(n))) {
  for (const name of readdirSync(join(jpcertDir, year))) {
    const m = name.match(/^(\d{6})\.csv$/);
    if (m) months.push({ ym: m[1], path: join(jpcertDir, year, name) });
  }
}
months.sort((a, b) => a.ym.localeCompare(b.ym));
const recent = months.slice(-12);

const popular = readFileSync(trancoDomains, "utf8")
  .split(/\r?\n/)
  .map((line) => line.slice(line.indexOf(",") + 1))
  .filter(Boolean)
  .slice(0, 100000);

const rows = recent.flatMap((f) => parseCsv(readFileSync(f.path, "utf8"), `${f.ym.slice(0, 4)}-${f.ym.slice(4)}`));
const index = buildIndex(rows, new Set(popular));

const out = join(import.meta.dirname, "..", "data");
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "jpcert.json"), JSON.stringify(index));
writeFileSync(join(out, "popular.json"), JSON.stringify(popular));

console.log(`JPCERT: ${recent[0]?.ym}〜${recent.at(-1)?.ym}、${rows.length}行 → ホスト ${Object.keys(index.hosts).length}件、ドメイン ${Object.keys(index.domains).length}件`);
console.log(`よく使われているドメイン: ${popular.length}件`);
