import { test } from "node:test";
import assert from "node:assert/strict";
import { check } from "../lib/check.ts";
import { defang, familyMessage, shouldAskFamily } from "../lib/family.ts";

const none = { reported: () => undefined, popular: () => false };

test("リンクは押せない形にする", () => {
  assert.equal(defang("https://jreastnavi-eki-net.help/login"), "jreastnavi-eki-net[.]help/login");
  assert.equal(defang("info@smbc-notice.xyz"), "info@smbc-notice[.]xyz");
});

test("怪しい連絡は、家族に送る文面に判定と理由が入り、元のリンクは押せない", () => {
  const result = check("【えきねっと】本日中に https://jreastnavi-eki-net.help/login からご確認ください\n差出人: 三井住友カード <info@smbc-notice.xyz>", none);
  assert.equal(shouldAskFamily(result), true);
  const text = familyMessage(result);
  assert.match(text, /「開かないでください」/);
  assert.match(text, /リンク: jreastnavi-eki-net\[\.\]help（えきねっとの名前を使った別のドメインです）/);
  assert.match(text, /差出人: info@smbc-notice\[\.\]xyz/);
  assert.match(text, /文面: 急がせる言い回しがある（期限つき）/);
  assert.doesNotMatch(text, /https?:\/\//);
  assert.doesNotMatch(text, /eki-net\.help/);
});

test("リンクの無い詐欺文面でも、急がせる言い回しがあれば家族に確かめる", () => {
  const result = check("未納料金があります。至急 050-1234-5678 までお電話ください。本日中にお支払いがない場合、法的措置に移行します。", none);
  assert.equal(result.overall, "empty");
  assert.equal(shouldAskFamily(result), true);
  const text = familyMessage(result);
  assert.match(text, /至急・期限つき・未払い・法的措置/);
  assert.match(text, /電話するように書いてある番号: 050-1234-5678/);
  assert.doesNotMatch(text, /押せない形/);
});

test("普通の連絡や公式のリンクでは出さない", () => {
  assert.equal(shouldAskFamily(check("明日の打ち合わせは10時からです https://example.org/", none)), false);
  assert.equal(shouldAskFamily(check("https://www.amazon.co.jp/", none)), false);
});
