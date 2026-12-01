// 貼られた文面（SMS やメールの本文まるごと）から、リンクと差出人アドレスと、急がせる言葉を拾う。

import { parse } from "tldts";
import type { Target } from "./analyze.ts";

export const MAX_TARGETS = 10;

// 偽の連絡でよく使われる、期限・停止・未払いで急がせる言い回し
const urgentPatterns: [RegExp, string][] = [
  [/至急|緊急/, "至急"],
  [/本日中|今日中|24時間以内|48時間以内|\d+時間以内/, "期限つき"],
  [/(?:利用|取引|アカウント|カード|サービス).{0,4}(?:停止|制限|凍結|ロック)|一時停止|ロックされ/, "利用停止"],
  [/不正(?:利用|アクセス|ログイン)|不審な(?:ログイン|アクセス|取引)/, "不正利用"],
  [/未払い|未納|滞納|料金.{0,3}(?:お支払い|未)/, "未払い"],
  [/不在|再配達|持ち戻り|お届けできません/, "不在・再配達"],
  [/本人確認|情報.{0,2}(?:更新|確認)|再設定|再登録/, "本人確認"],
  [/(?:ポイント|特典).{0,4}(?:失効|期限)|当選|還付|返金/, "ポイント・返金"],
  [/(?:法的|差し押さえ|訴訟|強制)/, "法的措置"],
];

// URL は英数字と記号だけで切る（日本語の SMS は「…/loginからご確認ください」のように空白なしで続くため）
const urlPattern = /(?:https?|ftp):\/\/[!#-&*-;=?-~]+/gi;
const angleAddressPattern = /([^\s<>"「」:：][^<>\n]*?)?\s*<\s*([^<>\s@]+@[^<>\s@]+)\s*>/g;
const emailPattern = /(?<![\w.%+-])[\w.%+-]+@(?:[a-z0-9-]+\.)+[a-z]{2,}(?![\w-])/gi;
const bareDomainPattern = /(?<![\w@./-])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,24}(?::\d{2,5})?(?:\/[^\s<>"'「」『』（）()、。，]*)?/gi;
const trailing = /[.,!?;:)\]}>」』）。、！？]+$/;

// 全角や「ドット」書き、hxxp のような無害化表記をふつうの形に戻す
export function normalize(text: string) {
  return text
    .normalize("NFKC")
    .replace(/\[\.\]|\(\.\)|［．］/g, ".")
    .replace(/\bhxxp(s?):\/\//gi, "http$1://");
}

export function urgentWords(text: string) {
  return urgentPatterns.filter(([pattern]) => pattern.test(text)).map(([, name]) => name);
}

// 電話をかけさせる手口の番号（家族に確かめてもらうときに添える）
const phonePattern = /(?<!\d)(?:0\d{1,4}-\d{1,4}-\d{3,4}|0[5-9]0\d{8}|0120\d{6}|0\d{9})(?!\d)/g;

export function phoneNumbers(text: string) {
  return [...new Set(normalize(text).match(phonePattern) ?? [])].slice(0, 3);
}

export type Extracted = { targets: Target[]; urgent: string[]; truncated: boolean };

export function extract(input: string): Extracted {
  const text = normalize(input).trim();
  if (!text) return { targets: [], urgent: [], truncated: false };

  // 空白のない1語で、英数字と記号だけか、URL の頭から始まるなら、それをそのまま1件として扱う
  // （hello のような読めない入力も「不明」として返す）。日本語の文面は空白なしで続くので、ここには入れない
  if (!/\s/.test(text) && !text.includes("<") && (/^[!-~]+$/.test(text) || /^[a-z][a-z0-9+.-]*:\/\//i.test(text))) {
    const address = text.replace(/^mailto:/i, "");
    const isEmail = !/^[a-z][a-z0-9+.-]*:\/\//i.test(text) && /^[^\s@/:]+@[^\s@/:]+$/.test(address);
    return {
      targets: [isEmail ? { kind: "メール", address, displayName: "" } : { kind: "URL", value: text }],
      urgent: [],
      truncated: false,
    };
  }

  const found: { at: number; target: Target; key: string }[] = [];
  let rest = text;
  // 拾った部分は空白に置きかえ、同じ文字を二重に拾わない（位置はずらさない）
  const take = (start: number, length: number) => {
    rest = rest.slice(0, start) + " ".repeat(length) + rest.slice(start + length);
  };

  for (const m of text.matchAll(angleAddressPattern)) {
    const displayName = (m[1] ?? "").replace(/^(?:From|差出人|送信者)\s*[:：]\s*/i, "").replace(/^"|"$/g, "").trim();
    const address = m[2];
    found.push({ at: m.index, target: { kind: "メール", address, displayName }, key: address.toLowerCase() });
    take(m.index, m[0].length);
  }

  for (const m of rest.matchAll(urlPattern)) {
    const value = m[0].replace(trailing, "");
    found.push({ at: m.index, target: { kind: "URL", value }, key: value.toLowerCase() });
    take(m.index, m[0].length);
  }

  for (const m of rest.matchAll(emailPattern)) {
    found.push({ at: m.index, target: { kind: "メール", address: m[0], displayName: "" }, key: m[0].toLowerCase() });
    take(m.index, m[0].length);
  }

  for (const m of rest.matchAll(bareDomainPattern)) {
    const value = m[0].replace(trailing, "");
    const host = value.split(/[/:]/)[0];
    // 実在する末尾（.com や .jp）で終わるものだけ。「ver1.2」や「file.txt」は拾わない
    if (!parse(host).isIcann) continue;
    found.push({ at: m.index, target: { kind: "URL", value }, key: value.toLowerCase() });
  }

  const seen = new Set<string>();
  const targets = found
    .sort((a, b) => a.at - b.at)
    .filter(({ key }) => (seen.has(key) ? false : (seen.add(key), true)))
    .map(({ target }) => target);

  return { targets: targets.slice(0, MAX_TARGETS), urgent: urgentWords(text), truncated: targets.length > MAX_TARGETS };
}
