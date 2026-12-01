// 怪しい連絡が来たときに、家族へ送る確認の文面をつくる。
// リンクは押せない形（https を外し、. を [.] に）にして、届いた本文そのものは入れない。

import type { CheckResult } from "./check.ts";
import type { Level, ScanResult } from "./analyze.ts";

const verdictWord: Partial<Record<Level, string>> = {
  danger: "開かないでください",
  warning: "注意が必要",
};

// 文面に急がせる言い回しがあれば、リンクが無くても家族に確かめる場面にする
export function shouldAskFamily(result: CheckResult) {
  return result.overall === "danger" || result.overall === "warning" || result.urgent.length > 0;
}

// jreastnavi-eki-net.help → jreastnavi-eki-net[.]help（LINE などで押せるリンクにならない）
export function defang(text: string) {
  return text.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "").replace(/\./g, "[.]");
}

function line(item: ScanResult) {
  const name = item.kind === "メール" ? defang(item.display.match(/<([^>]+)>/)?.[1] ?? item.display) : defang(item.hostname || item.display);
  const reason = item.findings.find((f) => f.level !== "info")?.title;
  const kind = item.kind === "メール" ? "差出人" : "リンク";
  return `・${kind}: ${name}${reason ? `（${reason}）` : ""}`;
}

export function familyMessage(result: CheckResult) {
  const suspicious = result.items.filter((item) => item.level === "danger" || item.level === "warning").slice(0, 3);
  const verdict = verdictWord[result.overall as Level];
  const lines = [
    "【ちょっと見てほしい】",
    "こんな連絡が届きました。開いたり返信したりする前に、一緒に確かめてもらえますか。",
    verdict ? `調べたら「${verdict}」と出ました。` : "",
    ...suspicious.map(line),
    result.urgent.length ? `・文面: 急がせる言い回しがある（${result.urgent.join("・")}）` : "",
    result.phones.length ? `・電話するように書いてある番号: ${result.phones.join("、")}` : "",
    suspicious.length ? "※リンクは押せない形にしてあります。" : "",
  ];
  return lines.filter(Boolean).join("\n");
}
