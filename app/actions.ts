"use server";

// 画面から呼ぶ判定。誰でも呼べる口なので、入力の型と長さ、呼ぶ回数をここで確かめる。
// 外へ問い合わせるのは決まった登録機関（RDAP / JPRS）だけで、貼られた URL を開くことはしない。
// 貼られた文面は判定に使うだけで、保存も記録もしない。

import { headers } from "next/headers";
import { check, domainsToLookUp, type CheckResult } from "@/lib/check.ts";
import { lists } from "@/lib/server/data.ts";
import { registeredOn } from "@/lib/server/registration.ts";

const MAX_TEXT = 5000;

// 1人あたり1分に30回まで（登録機関に迷惑をかけないため）。サーバーの入れ物ごとの簡易な数え方
const LIMIT = 30;
const WINDOW = 60_000;
const calls = new Map<string, { count: number; reset: number }>();

async function allowed() {
  const h = await headers();
  const who = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
  const now = Date.now();
  if (calls.size > 5000) for (const [key, value] of calls) if (value.reset < now) calls.delete(key);
  const entry = calls.get(who);
  if (!entry || entry.reset < now) {
    calls.set(who, { count: 1, reset: now + WINDOW });
    return true;
  }
  entry.count += 1;
  return entry.count <= LIMIT;
}

export async function scan(text: unknown, withRegistration: unknown): Promise<CheckResult> {
  if (!(await allowed())) throw new Error("少し時間をおいてから試してください");
  const input = typeof text === "string" ? text.slice(0, MAX_TEXT) : "";
  const { reported, popular, listChecked } = await lists();
  const quick = check(input, { reported, popular, listChecked });
  if (withRegistration !== true || quick.overall === "empty") return quick;

  const domains = domainsToLookUp(quick);
  const registered = Object.fromEntries(await Promise.all(domains.map(async (d) => [d, await registeredOn(d)] as const)));
  return check(input, { reported, popular, listChecked, registered });
}
