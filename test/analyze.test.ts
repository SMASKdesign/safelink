import { test } from "node:test";
import assert from "node:assert/strict";
import { check, type Lookups } from "../lib/check.ts";
import type { Context } from "../lib/analyze.ts";

const none: Lookups = { reported: () => undefined, popular: () => false };

function first(input: string, lookups: Lookups = none) {
  return check(input, lookups).items[0];
}
function level(input: string, lookups?: Lookups) {
  return first(input, lookups)?.level;
}

test("前の版で「安全」と出ていた偽サイトの形は、危険になる", () => {
  for (const input of [
    "https://paypal-login.com/",
    "https://amaz0n.co.jp",
    "https://аpple.com", // а はロシア文字
    "https://www.amazon.co.jp@evil.example/",
    "https://rakuten-card.co.jp-abcd.top/",
    "https://amazon.co.jp.evil.example/",
    "https://rnicrosoft.com/",
    "javascript:alert(1)",
    "http://203.0.113.5/login",
  ]) {
    assert.equal(level(input), "danger", input);
  }
});

test("JPCERT の一覧で見逃していた形を拾う", () => {
  assert.equal(level("https://jreastnavi-eki-net.help/"), "danger"); // えきねっと + .help
  assert.equal(level("https://smbccerd.qgmnl.com/"), "danger"); // 三井住友の名前を頭に
  assert.equal(level("https://pairs.lvnorbix.com/"), "danger"); // 公式ドメインの綴りの後ろに続き
  assert.equal(level("https://kuronekoyamato.co.jp.tazhenhaokan.com/"), "danger");
  assert.equal(level("https://sso-ni.fty-authid0826.com/"), "danger"); // @nifty を区切りでばらした形
  assert.equal(level("https://bdmzlxa8.yqspzy.top/"), "warning"); // でたらめな名前 + .top
  assert.equal(level("https://lg-spnf-yt0309s.web.app/"), "warning"); // 誰でも作れる置き場所
  assert.equal(level("https://n9lat9ac.duckdns.org/"), "warning");
});

test("知らないドメインは「公式」にせず、確かめた項目を並べる", () => {
  const result = first("https://example.org/");
  assert.equal(result.level, "unknown");
  assert.deepEqual(
    result.checks.map((c) => [c.label, c.state]),
    [
      ["会社名や似た綴りの偽装", "ok"],
      ["JPCERT/CC の偽サイト一覧", "unknown"],
      ["ドメインの登録日", "unknown"],
      ["通信の暗号化", "ok"],
      ["置き場所・末尾", "ok"],
    ],
  );
});

test("確かめたこと: 自社サイトは通った項目が材料として並ぶ", () => {
  const now = new Date("2026-12-01T00:00:00Z");
  const result = first("https://smask.co.jp/", { ...none, now, listChecked: true, registered: { "smask.co.jp": "2026-02-22" } });
  const byLabel = Object.fromEntries(result.checks.map((c) => [c.label, c]));
  assert.equal(byLabel["JPCERT/CC の偽サイト一覧"].result, "載っていない");
  assert.equal(byLabel["ドメインの登録日"].result, "2026年2月（9か月前）");
  assert.equal(byLabel["ドメインの登録日"].state, "ok");
  assert.match(byLabel["ドメインの種類"].result, /\.co\.jp/);
  assert.ok(result.checks.every((c) => c.state === "ok"));
});

test("確かめたこと: 偽サイトは引っかかった項目が × になる", () => {
  const result = first("http://jreastnavi-eki-net.help/login");
  const byLabel = Object.fromEntries(result.checks.map((c) => [c.label, c.state]));
  assert.equal(byLabel["会社名や似た綴りの偽装"], "ng");
  assert.equal(byLabel["通信の暗号化"], "warn");
  assert.equal(byLabel["置き場所・末尾"], "warn");
});

test("普通のサイトを疑いすぎない", () => {
  for (const input of [
    "https://sample-shop.co.jp/",
    "https://pineapple-farm.jp/",
    "https://www.oricon.co.jp/",
    "https://infoamazonia.org/",
    "https://blue-plus.net/",
    "https://smarthr.jp/", // 略語の名前（でたらめ判定だけでは注意にしない）
    "http://192.168.0.1/", // 家のルーター
    "https://xn--eckwd4c7c.xn--zckzah/", // 日本語ドメイン（ドメイン.テスト）
  ]) {
    assert.equal(level(input), "unknown", input);
  }
});

test("会社名入りでも、.co.jp やよく使われているドメインは言い切らない", () => {
  assert.equal(level("https://rakuten-edy.co.jp/"), "unknown");
  const popular: Lookups = { ...none, popular: (h) => h.endsWith("nhk-ondemand.jp") };
  assert.equal(level("https://www.nhk-ondemand.jp/", popular), "unknown");
  assert.equal(level("https://www.nhk-ondemand.jp/"), "danger");
});

test("国別の公式ドメインと同じ形（google.de）は危険にしない", () => {
  assert.equal(level("https://google.de/"), "unknown");
  assert.equal(level("https://www.amazon.co.za/"), "unknown");
});

test("公式ドメインとそのサブドメインは公式として出す", () => {
  assert.equal(level("https://www.amazon.co.jp/"), "known");
  assert.equal(level("https://login.microsoftonline.com/"), "known");
  assert.equal(level("https://www.smbc-card.com/"), "known");
  assert.equal(level("https://www.eki-net.com/"), "known");
});

test("Amazon の S3 に置かれたページは Amazon の公式扱いにしない", () => {
  assert.equal(level("https://mdxv8od094r6comg.s3.us-west-1.amazonaws.com/index.html"), "warning");
});

test("公式でも http なら注意に下げる", () => {
  assert.equal(level("http://amazon.co.jp/"), "warning");
});

test("短縮URLは注意、普通の言葉でもある名前（apple）も注意どまり", () => {
  assert.equal(level("https://bit.ly/abc"), "warning");
  assert.equal(level("https://apple-support.jp/"), "warning");
});

test("JPCERT の一覧に載っていれば、形が普通でも出す", () => {
  const reported = (match: "host" | "domain"): Lookups => ({ ...none, reported: (): Context["reported"] => ({ match, month: "2026-09" }) });
  assert.equal(level("https://hockeygijon.com/x", reported("host")), "danger");
  assert.equal(level("https://hockeygijon.com/x", reported("domain")), "warning");
});

test("登録日: 30日未満は注意、ほかの手がかりと重なれば危険", () => {
  const now = new Date("2026-11-29T00:00:00Z");
  const reg = (domain: string, date: string): Lookups => ({ ...none, now, registered: { [domain]: date } });
  assert.equal(level("https://example.org/", reg("example.org", "2026-11-20")), "warning");
  assert.equal(level("https://example.top/", reg("example.top", "2026-11-20")), "danger");
});

test("登録日: 1年未満だけでは注意にしない。でたらめな名前と重なれば注意", () => {
  const now = new Date("2026-11-29T00:00:00Z");
  const reg = (domain: string): Lookups => ({ ...none, now, registered: { [domain]: "2026-05-01" } });
  const young = first("https://example.org/", reg("example.org"));
  assert.equal(young.level, "unknown");
  assert.ok(young.findings.some((f) => f.title.includes("か月")));
  assert.equal(level("https://yqspzy.com/", reg("yqspzy.com")), "warning");
});

test("自社サイト: 登録1年未満の .co.jp を疑わない（smask.co.jp は 2026-02 登録）", () => {
  const now = new Date("2026-12-01T00:00:00Z");
  const lookups: Lookups = { ...none, now, registered: { "smask.co.jp": "2026-02-22" } };
  for (const input of ["https://smask.co.jp/", "https://www.smask.co.jp/works/"]) {
    const result = first(input, lookups);
    assert.equal(result.level, "unknown", input);
    assert.ok(!result.findings.some((f) => f.level !== "info"), input);
  }
  // 登記のある会社しか取れない種類でも、作ったばかり（30日未満）なら添え書きだけ
  assert.equal(level("https://example.co.jp/", { ...none, now, registered: { "example.co.jp": "2026-11-28" } }), "unknown");
});

test("登録日: 古ければ添え書きだけ", () => {
  const now = new Date("2026-11-29T00:00:00Z");
  const withDate = (date: string | null): Lookups => ({ ...none, now, registered: { "example.org": date } });
  const old = first("https://example.org/", withDate("2010-01-01"));
  assert.equal(old.level, "unknown");
  assert.ok(old.findings.some((f) => f.title.includes("年以上前")));
  const unknown = first("https://example.org/", withDate(null));
  assert.ok(unknown.findings.some((f) => f.title.includes("確かめられません")));
});

test("登録日は、無料の置き場所や公式ドメインでは調べない", () => {
  assert.equal(first("https://foo.github.io/").registrable, "");
  assert.equal(first("https://www.amazon.co.jp/").registrable, "");
  assert.equal(first("https://shop.example.co.jp/a").registrable, "example.co.jp");
});

test("メール: 公式ドメインでも、送信元は偽れることを添える", () => {
  const result = first("noreply@amazon.co.jp");
  assert.equal(result.kind, "メール");
  assert.equal(result.level, "known");
  assert.ok(result.findings.some((f) => f.title.includes("偽れます")));
});

test("メール: 表示名つきの形を読み、名乗りと送信元の食い違いを見る", () => {
  const result = first("Amazon <x@evil.example>");
  assert.equal(result.kind, "メール");
  assert.equal(result.level, "danger");
  assert.equal(result.hostname, "evil.example");
  assert.equal(level('"楽天カード" <info@gmail.com>'), "danger");
  assert.equal(level("Amazon <shipment@amazon.co.jp>"), "known");
});

test("メール: 偽装ドメインは送信元でも見つける", () => {
  assert.equal(level("support@amaz0n-jp.com"), "danger");
  assert.equal(level("mailto:info@sample-shop.co.jp"), "unknown");
});

test("空と読めない入力", () => {
  assert.equal(check("   ", none).overall, "empty");
  for (const input of ["https://exa mple.com", "hello"]) {
    const result = first(input);
    assert.equal(result.kind, "不明", input);
    assert.equal(result.level, "unknown", input);
  }
});
