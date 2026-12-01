import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanOcrText } from "../lib/ocrText.ts";

test("日本語の字の間の空白を消し、英数字の間の空白は残す", () => {
  assert.equal(cleanOcrText("お 客 様 の ア カ ウ ン ト は 停 止 さ れ ま し た"), "お客様のアカウントは停止されました");
  assert.equal(cleanOcrText("至 急 050-1234-5678 ま で"), "至急 050-1234-5678 まで");
});

test("折り返された URL をつなぐ", () => {
  assert.equal(cleanOcrText("本日中に https://jreastnavi-eki-\nnet.help/login\nからご確認ください"), "本日中に https://jreastnavi-eki-net.help/login\nからご確認ください");
  assert.equal(cleanOcrText("https://jreastnavi\n-eki-net.help/"), "https://jreastnavi-eki-net.help/");
});

test("URL のあとの普通の行はつながない", () => {
  assert.equal(cleanOcrText("https://example.com/\nお問い合わせはこちら"), "https://example.com/\nお問い合わせはこちら");
  assert.equal(cleanOcrText("確認してください\nabc"), "確認してください\nabc");
});

test("吹き出しの折り返しで切れた日本語の文をつなぐ（文の終わりではつながない）", () => {
  assert.equal(
    cleanOcrText("【えきねっと】お客様のアカウントは一時停止さ\nれています。本日中に下記より再開手続きを\nお願いします。https://jreastnavi-eki-net.help/login"),
    "【えきねっと】お客様のアカウントは一時停止されています。本日中に下記より再開手続きをお願いします。https://jreastnavi-eki-net.help/login",
  );
  assert.equal(cleanOcrText("届きました。\n確認してください"), "届きました。\n確認してください");
});

test("全角は半角にし、空行は落とす", () => {
  assert.equal(cleanOcrText("ｈｔｔｐｓ：／／ｅｘａｍｐｌｅ．ｃｏｍ\n\n\n終わり"), "https://example.com\n終わり");
});
