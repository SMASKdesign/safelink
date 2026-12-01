// 文面 → 拾ったリンク・アドレスごとの判定。ネットにはつながない（登録日は呼び出し側が調べて渡す）。

import { analyzeTarget, type Level, type ScanResult } from "./analyze.ts";
import { extract, phoneNumbers } from "./extract.ts";
import type { Context } from "./analyze.ts";

export type Lookups = {
  reported: (hostname: string) => Context["reported"];
  popular: (hostname: string) => boolean;
  // JPCERT/CC の一覧が取り込まれているか
  listChecked?: boolean;
  // 登録日。キーは ScanResult.registrable。入っていないドメインは「まだ調べていない」
  registered?: Record<string, string | null>;
  now?: Date;
};

export type CheckResult = {
  overall: Level | "empty";
  items: ScanResult[];
  urgent: string[];
  // 文面にあった電話番号
  phones: string[];
  truncated: boolean;
};

const rank: Record<Level, number> = { danger: 3, warning: 2, unknown: 1, known: 0 };

export function check(text: string, lookups: Lookups): CheckResult {
  const { targets, urgent, truncated } = extract(text);

  const items = targets.map((target) => {
    // まず形だけで見て、照らすドメインを決めてから、外の情報を足してもう一度見る
    const first = analyzeTarget(target, { now: lookups.now });
    const host = first.hostname;
    const ctx: Context = {
      now: lookups.now,
      urgent,
      popular: host ? lookups.popular(host) : false,
      listChecked: lookups.listChecked,
      reported: host ? lookups.reported(host) : undefined,
      registered: first.registrable && lookups.registered ? lookups.registered[first.registrable] : undefined,
    };
    return analyzeTarget(target, ctx);
  });

  const overall = items.length ? items.reduce<Level>((worst, item) => (rank[item.level] > rank[worst] ? item.level : worst), "known") : "empty";
  return { overall, items, urgent, phones: phoneNumbers(text), truncated };
}

// 登録日を調べるべきドメイン（重複なし）
export function domainsToLookUp(result: CheckResult) {
  return [...new Set(result.items.map((item) => item.registrable).filter(Boolean))];
}
