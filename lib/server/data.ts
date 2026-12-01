// data/ の一覧を一度だけ読み、引く関数にして返す（サーバー側だけ）。
// 一覧は scripts/update-data.ts で作る。無いときは照合なしで動く。

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "tldts";
import { findReported, type ReportedIndex } from "../reported.ts";
import type { Lookups } from "../check.ts";

type Loaded = { reported: Lookups["reported"]; popular: Lookups["popular"]; listChecked: boolean; through: string };

let loading: Promise<Loaded> | null = null;

async function readJson<T>(name: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(join(process.cwd(), "data", name), "utf8")) as T;
  } catch {
    return null;
  }
}

async function load(): Promise<Loaded> {
  const [index, popularList] = await Promise.all([readJson<ReportedIndex>("jpcert.json"), readJson<string[]>("popular.json")]);
  const popular = new Set(popularList ?? []);
  return {
    through: index?.through ?? "",
    listChecked: Boolean(index),
    reported: (hostname) => (index ? findReported(index, hostname) : undefined),
    popular: (hostname) => popular.has(parse(hostname).domain ?? ""),
  };
}

export function lists() {
  loading ??= load();
  return loading;
}
