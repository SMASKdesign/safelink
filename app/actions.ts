"use server";

// 画面から呼ぶ判定。誰でも呼べる口なので、入力の型と長さをここで確かめる。
// 外へ問い合わせるのは決まった登録機関（RDAP / JPRS）だけで、貼られた URL を開くことはしない。

import { check, domainsToLookUp, type CheckResult } from "@/lib/check.ts";
import { lists } from "@/lib/server/data.ts";
import { registeredOn } from "@/lib/server/registration.ts";

const MAX_TEXT = 5000;

export async function scan(text: unknown, withRegistration: unknown): Promise<CheckResult> {
  const input = typeof text === "string" ? text.slice(0, MAX_TEXT) : "";
  const { reported, popular, listChecked } = await lists();
  const quick = check(input, { reported, popular, listChecked });
  if (withRegistration !== true || quick.overall === "empty") return quick;

  const domains = domainsToLookUp(quick);
  const registered = Object.fromEntries(await Promise.all(domains.map(async (d) => [d, await registeredOn(d)] as const)));
  return check(input, { reported, popular, listChecked, registered });
}
