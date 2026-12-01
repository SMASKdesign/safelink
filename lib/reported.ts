// JPCERT/CC が公開しているフィッシングURL一覧（https://github.com/JPCERTCC/phishurl-list）を、
// ホスト名とドメインで引ける形にする。作るのは scripts/update-jpcert.ts、引くのはサーバー側だけ。

import { isKnownHost, listDomain } from "./analyze.ts";
import type { Context } from "./analyze.ts";

export type ReportedIndex = {
  // いつの一覧までか（"2026-09" など）
  through: string;
  hosts: Record<string, string>;
  domains: Record<string, string>;
};

export type ReportedRow = { month: string; url: string };

// 一覧の CSV（date,URL,description）を行に分ける。URL に , が入っていても壊れないよう、日付と末尾のブランド名だけ外す
export function parseCsv(text: string, month: string): ReportedRow[] {
  const rows: ReportedRow[] = [];
  for (const line of text.split(/\r?\n/).slice(1)) {
    const first = line.indexOf(",");
    const last = line.lastIndexOf(",");
    if (first === -1 || last <= first) continue;
    rows.push({ month, url: line.slice(first + 1, last).trim() });
  }
  return rows;
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return "";
  }
}

// popular: 人気サイトの一覧（Tranco の上位）にあるドメイン。乗っ取られて一時的に載っても、ドメインごと疑うと誤りが多いので、
// ドメイン単位の照合からは外す（ホスト名がぴったり一致したときだけ出す）。
export function buildIndex(rows: ReportedRow[], popular: Set<string> = new Set()): ReportedIndex {
  const hosts: Record<string, string> = {};
  const domains: Record<string, string> = {};
  let through = "";

  for (const { month, url } of rows) {
    const host = hostOf(url);
    if (!host || isKnownHost(host)) continue;
    if (month > through) through = month;
    if (!hosts[host] || hosts[host] < month) hosts[host] = month;

    const domain = listDomain(host);
    if (!domain || popular.has(domain) || popular.has(host)) continue;
    if (!domains[domain] || domains[domain] < month) domains[domain] = month;
  }

  return { through, hosts, domains };
}

export function findReported(index: ReportedIndex, hostname: string): Context["reported"] {
  const host = hostname.toLowerCase();
  if (index.hosts[host]) return { match: "host", month: index.hosts[host] };
  const domain = listDomain(host);
  if (domain && index.domains[domain]) return { match: "domain", month: index.domains[domain] };
  return undefined;
}
