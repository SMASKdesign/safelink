import { test } from "node:test";
import assert from "node:assert/strict";
import { extract, MAX_TARGETS } from "../lib/extract.ts";
import { check } from "../lib/check.ts";

const none = { reported: () => undefined, popular: () => false };

test("SMS の文面から、スキームのないリンクと急がせる言葉を拾う", () => {
  const sms = "【えきねっと】お客様のアカウントは一時停止されています。本日中に eki-net-idmember.help/login からご確認ください。";
  const { targets, urgent } = extract(sms);
  assert.deepEqual(targets, [{ kind: "URL", value: "eki-net-idmember.help/login" }]);
  assert.ok(urgent.includes("利用停止"));
  assert.ok(urgent.includes("期限つき"));
});

test("空白のない日本語の SMS でも、リンクだけを切り出す", () => {
  const sms = "【ヤマト運輸】お荷物をお届けしましたが不在のため持ち帰りました。https://kuronekoyamato.co.jp.tazhenhaokan.com/loginからご確認ください。";
  const { targets, urgent } = extract(sms);
  assert.deepEqual(targets, [{ kind: "URL", value: "https://kuronekoyamato.co.jp.tazhenhaokan.com/login" }]);
  assert.ok(urgent.includes("不在・再配達"));
  assert.equal(check(sms, none).overall, "danger");
});

test("文面にリンクが無ければ、空として返す", () => {
  assert.equal(check("明日の会議は10時からです。よろしくお願いします。", none).overall, "empty");
});

test("メール本文から、差出人とリンクを順に拾い、同じものは1回だけ", () => {
  const mail = [
    "差出人: Amazon.co.jp <account-update@amaz0n-security.com>",
    "お支払い方法を更新してください。",
    "https://amaz0n-security.com/verify?id=1",
    "https://amaz0n-security.com/verify?id=1",
    "お問い合わせ: support@amaz0n-security.com",
  ].join("\n");
  const { targets } = extract(mail);
  assert.equal(targets.length, 3);
  assert.deepEqual(targets[0], { kind: "メール", address: "account-update@amaz0n-security.com", displayName: "Amazon.co.jp" });
  assert.equal(targets[1].kind, "URL");
  assert.deepEqual(targets[2], { kind: "メール", address: "support@amaz0n-security.com", displayName: "" });
});

test("全角や無害化表記（hxxp、[.]）を戻して読む", () => {
  const { targets } = extract("こちら→ ｈｔｔｐｓ：／／ｅｘａｍｐｌｅ．ｃｏｍ と hxxp://bad[.]example[.]top/a");
  assert.deepEqual(targets.map((t) => (t.kind === "URL" ? t.value : "")), ["https://example.com", "http://bad.example.top/a"]);
});

test("ドメインらしく見えるだけの語（バージョン番号やファイル名）は拾わない", () => {
  const { targets } = extract("ver1.2 に更新、report.pdf を添付、詳しくは example.co.jp まで。");
  assert.deepEqual(targets, [{ kind: "URL", value: "example.co.jp" }]);
});

test("急がせる文面と知らないドメインが重なると注意になる", () => {
  const plain = check("詳しくは https://example.org/ を見てください", none);
  const urgent = check("至急！ご利用停止を避けるため https://example.org/ から本人確認を", none);
  assert.equal(plain.items[0].level, "unknown");
  assert.equal(urgent.items[0].level, "warning");
  assert.equal(urgent.overall, "warning");
});

test("いちばん悪い判定を全体の判定にする", () => {
  const result = check("公式 https://www.amazon.co.jp/ と偽 https://paypal-login.com/", none);
  assert.equal(result.items.length, 2);
  assert.equal(result.overall, "danger");
});

test(`拾うのは最大${MAX_TARGETS}件まで`, () => {
  const many = Array.from({ length: 12 }, (_, i) => `https://site${i}.example.com/`).join(" ");
  const { targets, truncated } = extract(many);
  assert.equal(targets.length, MAX_TARGETS);
  assert.equal(truncated, true);
});
