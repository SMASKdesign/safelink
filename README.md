# セーフリンク

届いた SMS やメールの文面（またはスクリーンショット）を貼ると、リンクと差出人を調べて、偽物によくある手口を探す道具です。リンク先のページは開きません。

- 会社名や似た綴りの偽装（`kuronekoyamato.co.jp.xxx.com`、`amaz0n` など）、見た目の似た別の文字、`@` の前の飾り
- JPCERT/CC のフィッシングURL一覧との照合
- ドメインの登録日（RDAP / JPRS WHOIS。どちらも無料・鍵なし）
- 詐欺で多い末尾、誰でも作れる置き場所、急がせる言い回し
- 怪しいときは「ちょっと待って。家族に確かめよう」と、家族に送る文面（リンクは押せない形）を出す
- スクショは端末の中で読み取る（tesseract.js）。画像はサーバーに送らない

「怪しい点なし」は、確かめた項目で手口が見つからなかったという意味で、安全の保証ではありません。

**使ってみる:** https://safelink-lac.vercel.app （検索には出さない設定です。貼った文面は判定に使うだけで保存しません）

## 動かし方

```sh
npm install
node scripts/update-data.ts <JPCERTCC/phishurl-list を clone したフォルダ> <Tranco の top-1m.csv>
npm run build
npm run start   # http://localhost:5552
```

`data/`（JPCERT/CC の一覧と Tranco の上位ドメイン）は利用条件を確かめていないのでリポジトリに入れていません（公開サイトではサーバーの中で照合にだけ使い、ファイルとしては配っていません）。上の `update-data.ts` で作ります。無くても動きますが、一覧との照合は「調べていない」になります。

- JPCERT/CC の一覧: `git clone --depth 1 https://github.com/JPCERTCC/phishurl-list`
- Tranco: https://tranco-list.eu/top-1m.csv.zip を展開

## 確かめ方

```sh
npm test                 # 判定・文面の読み取り・家族あての文面のテスト
node scripts/measure.ts <phishurl-list> <ドメイン単位の top-1m.csv> <サブドメイン込みの top-1m.csv>
node scripts/check-age.ts <JPCERT の月の CSV> <ドメイン単位の top-1m.csv> 100
```

2026-09 の JPCERT/CC の一覧（2,272件）で、文字の形と一覧の照合だけで「危険」10.3%・「注意」44.6%。Tranco 10万位より下の普通のサイトを「注意」にしてしまう割合は 2.1%（.jp は 0.6%）。

キャラクター（ドラ・シュン）は SMASK のものです。
