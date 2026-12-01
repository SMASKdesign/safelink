"use client";

import { useRef, useState, useTransition, type ClipboardEvent, type DragEvent, type FormEvent, type KeyboardEvent } from "react";
import type { Check, FindingLevel, Level, ScanResult } from "@/lib/analyze.ts";
import type { CheckResult } from "@/lib/check.ts";
import { scan } from "./actions.ts";
import Chara from "./Chara.tsx";
import FamilyCheck from "./FamilyCheck.tsx";
import { shouldAskFamily } from "@/lib/family.ts";
import { imagesIn, MAX_SHOTS, useScreenshotReader } from "./useScreenshotReader.ts";
import styles from "./checker.module.css";

const levelLabel: Record<Level, string> = {
  danger: "開かないでください",
  warning: "注意が必要です",
  unknown: "怪しい点なし",
  known: "公式ドメインと一致",
};

const overallNote: Record<Level, string> = {
  danger: "偽物の手口がはっきり出ています。リンクは押さず、届いた連絡にも返信しないでください。",
  warning: "偽物によくある形が含まれています。リンクは押さずに、公式アプリやブックマークから確かめてください。",
  unknown: "下の項目を確かめたかぎり、偽物によくある手口はありませんでした。ただ本物そっくりの偽サイトもあるので、心当たりのない連絡のリンクは公式アプリやブックマークから開くのが確実です。",
  known: "登録してある公式ドメインと一致しました。それでも、届いたリンクより公式アプリから開くほうが確実です。",
};

const mark: Record<FindingLevel, string> = { danger: "×", warning: "!", info: "・" };
const rank: Record<Level, number> = { danger: 3, warning: 2, unknown: 1, known: 0 };

const placeholder = "届いた文面をそのまま貼り付け（URLやアドレスだけでも可）。例: 【えきねっと】アカウントを一時停止しました https://…";

function preview(text: string) {
  // スクショの1行目は送り主の番号や時刻のことが多いので、中身のありそうな行を選ぶ
  const lines = text.trim().split(/\n/);
  const line = lines.find((l) => /[^\x00-\x7f]{6,}|https?:\/\//.test(l)) ?? lines[0];
  return line.length > 26 ? `${line.slice(0, 26)}…` : line;
}

function kindLabel(item: ScanResult) {
  return item.kind === "不明" ? "入力" : item.kind === "メール" ? "差出人・アドレス" : "リンク";
}

// アドレスなら @ の前（名前）を薄く添える
function localPart(item: ScanResult) {
  if (item.kind !== "メール") return "";
  const address = item.display.match(/<([^>]+)>/)?.[1] ?? item.display;
  return address.slice(0, address.lastIndexOf("@") + 1);
}

function Dissected({ item }: { item: ScanResult }) {
  if (!item.parts.length) {
    return (
      <p className={styles.domain} translate="no">
        {item.hostname || item.display}
      </p>
    );
  }
  const local = localPart(item);
  return (
    <p className={styles.domain} translate="no">
      {local ? <span className={styles.local}>{local}</span> : null}
      {item.parts.map((part) => (
        <span key={part.role + part.text} className={styles.part} data-tone={part.tone}>
          <span className={styles.partText}>{part.text}</span>
          <span className={styles.partNote} translate="yes">
            {part.note}
          </span>
        </span>
      ))}
    </p>
  );
}

const checkMark: Record<Check["state"], string> = { ok: "✓", warn: "!", ng: "×", unknown: "?" };
const checkWord: Record<Check["state"], string> = { ok: "問題なし", warn: "注意", ng: "問題あり", unknown: "不明" };

// 確かめた項目を、通ったものも含めて並べる（判断の材料）
function Checks({ item, checking }: { item: ScanResult; checking: boolean }) {
  if (!item.checks.length) return null;
  return (
    <div className={styles.checks}>
      <h3 className={styles.checksTitle}>確かめたこと</h3>
      <ul className={styles.checkList}>
        {item.checks.map((check) => (
          <li key={check.label} className={styles.check} data-state={check.state}>
            <span className={styles.checkMark} aria-hidden="true">
              {checkMark[check.state]}
            </span>
            <span className={styles.checkLabel}>{check.label}</span>
            <span className={styles.checkResult}>
              <span className={styles.visuallyHidden}>{checkWord[check.state]}: </span>
              {check.state === "unknown" && check.result === "調べています" && !checking ? "分からなかった" : check.result}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// スクショから読んだときは、元の画像と見比べてもらう（読み取りで1文字ずれることがある）
function ShotNote({ srcs, skipped }: { srcs: string[]; skipped: number }) {
  return (
    <figure className={styles.shot}>
      <div className={styles.shotImages} data-count={srcs.length}>
        {srcs.map((src, index) => (
          // eslint-disable-next-line @next/next/no-img-element -- 端末の中の画像（blob:）なので next/image は使えない
          <img key={src} src={src} alt={srcs.length > 1 ? `読み取ったスクリーンショット ${index + 1}枚目` : "読み取ったスクリーンショット"} className={styles.shotImage} />
        ))}
      </div>
      <figcaption className={styles.shotNote}>
        {srcs.length > 1 ? `スクショ${srcs.length}枚から読み取った文字をつなげて調べました。` : "スクショから読み取った文字で調べました。"}
        {skipped > 0 ? `（一度に読めるのは${MAX_SHOTS}枚までなので、残りの${skipped}枚は読んでいません）` : ""}読み取りで1文字違うこともあるので、とくにリンクが元の画面と同じか見比べてください。違っていたら、上の欄を直して「確認する」を押してください。
      </figcaption>
    </figure>
  );
}

function Findings({ item }: { item: ScanResult }) {
  return (
    <ul className={styles.findings}>
      {item.findings.map((finding) => (
        <li key={finding.title} className={styles.finding} data-level={finding.level}>
          <span aria-hidden="true" className={styles.mark}>
            {mark[finding.level]}
          </span>
          <span>
            <strong className={styles.findingTitle}>{finding.title}</strong>
            <span className={styles.findingDetail}>{finding.detail}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function Checker({ through }: { through: string }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<CheckResult | null>(null);
  const [checkingAge, setCheckingAge] = useState(false);
  const [failed, setFailed] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [isPending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  // スクショから読んだときの画像（結果の横に並べて、読み取り違いを見比べてもらう）
  const [shots, setShots] = useState<{ srcs: string[]; skipped: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const run = (input: string) => {
    const value = input.trim();
    if (!value) return;
    const id = ++request.current;
    setHistory((items) => [value, ...items.filter((item) => item !== value)].slice(0, 5));

    setFailed(false);
    startTransition(async () => {
      let quick: CheckResult;
      try {
        quick = await scan(value, false);
      } catch {
        if (id === request.current) setFailed(true);
        return;
      }
      if (id !== request.current) return;
      setResult(quick);
      if (!quick.items.some((item) => item.registrable)) return;

      // 登録日は外の登録機関に聞くので時間がかかる。先に形だけの結果を出し、あとから差し替える
      setCheckingAge(true);
      try {
        const full = await scan(value, true);
        if (id === request.current) setResult(full);
      } catch {
        // 登録日が取れなくても、形だけの結果はそのまま見せておく
      } finally {
        if (id === request.current) setCheckingAge(false);
      }
    });
  };

  const clearShots = () =>
    setShots((prev) => {
      prev?.srcs.forEach((src) => URL.revokeObjectURL(src));
      return null;
    });

  const reader = useScreenshotReader((ocrText, images, skipped) => {
    setShots((prev) => {
      prev?.srcs.forEach((src) => URL.revokeObjectURL(src));
      return { srcs: images, skipped };
    });
    setText(ocrText);
    run(ocrText);
  });

  // 画像を貼り付けたら読み取る（文字の貼り付けはそのまま）
  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const images = imagesIn(event.clipboardData.files);
    if (!images.length) return;
    event.preventDefault();
    reader.read(images);
  };

  const onDragOver = (event: DragEvent<HTMLFormElement>) => {
    if (![...event.dataTransfer.types].includes("Files")) return;
    event.preventDefault();
    setDragging(true);
  };

  const onDrop = (event: DragEvent<HTMLFormElement>) => {
    setDragging(false);
    const images = imagesIn(event.dataTransfer.files);
    if (!images.length) return;
    event.preventDefault();
    reader.read(images);
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    run(text);
  };

  // 文面は複数行なので Enter は改行。Ctrl / ⌘ + Enter で確認（日本語変換の確定とはぶつからない）
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      formRef.current?.requestSubmit();
    }
  };

  const items = result?.items ?? [];
  // いちばん危ないものを大きく。残りは小さな行で
  const worst = items.reduce<ScanResult | null>((w, item) => (!w || rank[item.level] > rank[w.level] ? item : w), null);
  const others = items.filter((item) => item !== worst);
  const links = items.filter((item) => item.kind === "URL").length;
  const senders = items.filter((item) => item.kind === "メール").length;
  const unreadable = items.length > 0 && items.every((item) => item.kind === "不明");

  return (
    <main className={styles.page}>
      <div className={styles.top}>
        <header className={styles.header}>
          <Chara mood="hello" className={styles.headerChara} priority />
          <div>
            <h1 className={styles.title}>セーフリンク</h1>
            <p className={styles.lead}>届いたSMSやメールを貼ると、リンクと差出人を嗅ぎ分けて、偽物の手口を見つけます。</p>
          </div>
        </header>

        <form
          ref={formRef}
          aria-label="文面を確認"
          onSubmit={onSubmit}
          onDragOver={onDragOver}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={styles.form}
          data-dragging={dragging}
        >
          <label htmlFor="target" className={styles.label}>
            確認する文面
          </label>
          <textarea
            id="target"
            name="target"
            className={styles.field}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            placeholder={placeholder}
            rows={4}
            maxLength={5000}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-describedby="target-hint"
          />
          <div className={styles.actions}>
            <p id="target-hint" className={styles.hint}>
              リンクは開かずに、文字だけを調べます。スクショは何枚かまとめて選べます（5枚まで）。貼り付けやドロップでも読めます（画像はこの端末の中で読み、外へは送りません）。
            </p>
            <div className={styles.buttons}>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(event) => {
                  const images = imagesIn(event.target.files);
                  if (images.length) reader.read(images);
                  event.target.value = "";
                }}
              />
              <button type="button" className={styles.secondary} onClick={() => fileRef.current?.click()} disabled={reader.state.phase === "reading"}>
                スクショから読む
              </button>
              <button type="submit" className={styles.submit} disabled={isPending && !result}>
                {isPending && !result ? "嗅いでいます…" : "確認する"}
              </button>
            </div>
          </div>

          <div role="status" className={styles.reading}>
            {reader.state.phase === "reading" ? (
              <>
                <span>{reader.state.step}…</span>
                <progress className={styles.readingBar} max={1} value={reader.state.progress ?? undefined} aria-label="スクショの読み取り" />
              </>
            ) : reader.state.phase === "failed" ? (
              <span className={styles.readingFailed}>{reader.state.message}</span>
            ) : null}
          </div>

          {history.length > 0 ? (
            <div className={styles.history}>
              <span className={styles.historyLabel}>最近の確認</span>
              {history.map((item) => (
                <button
                  key={item}
                  type="button"
                  title={item}
                  className={styles.chip}
                  onClick={() => {
                    clearShots();
                    setText(item);
                    run(item);
                  }}
                >
                  {preview(item)}
                </button>
              ))}
            </div>
          ) : null}
        </form>
      </div>

      {/* 結果は読み上げにも届くよう、空のうちから live region を置いておく */}
      <div aria-live="polite">
        {failed ? (
          <p className={styles.error} role="alert">
            確認できませんでした。通信が切れていないか確かめて、少し時間をおいてからもう一度「確認する」を押してください。
          </p>
        ) : null}

        {result?.overall === "empty" ? (
          result.urgent.length > 0 ? (
            <section aria-label="判定結果" className={styles.results}>
              {shots ? <ShotNote srcs={shots.srcs} skipped={shots.skipped} /> : null}
              <p className={styles.textOnly}>
                リンクや差出人のアドレスはありませんでしたが、文面に<strong>急がせる言い回し（{result.urgent.join("・")}）</strong>があります。返信や電話をさせる詐欺の決まった型です。
              </p>
              <FamilyCheck result={result} />
            </section>
          ) : (
            <p className={styles.empty}>URLやメールアドレスが見つかりませんでした。文面のどこかにリンクが入っているか確かめてください。</p>
          )
        ) : null}

        {result && result.overall !== "empty" && worst ? (
          <section aria-label="判定結果" className={styles.results}>
            {shots ? <ShotNote srcs={shots.srcs} skipped={shots.skipped} /> : null}
            <div className={styles.hero} data-level={result.overall}>
              {/* 判定だけを、少し傾けた色の札に。SMASK のドラとシュンが札の縁からはみ出す */}
              <div className={styles.verdictCard}>
                <p className={styles.kicker}>
                  リンク {links}件・差出人 {senders}件を嗅ぎ分けました
                  {result.truncated ? "（多いので先頭の10件まで）" : ""}
                  {others.length ? "。いちばん気になるのはこれ" : ""}
                </p>
                <h2 className={styles.verdict}>{unreadable ? "読み取れませんでした" : levelLabel[result.overall]}</h2>
                <p className={styles.verdictNote}>{unreadable ? "URLやメールアドレスの形になっていません。途中の空白や、コピーの取りこぼしがないか確かめてください。" : overallNote[result.overall]}</p>
                <Chara mood={result.overall} className={styles.heroChara} />
              </div>

              <div className={styles.subject}>
                <p className={styles.subjectKind}>{kindLabel(worst)}</p>
                <Dissected item={worst} />
                {worst.kind === "URL" && worst.display !== worst.hostname ? (
                  <p className={styles.full} translate="no">
                    {worst.display}
                  </p>
                ) : null}
              </div>

              <div className={styles.reasons}>
                <Checks item={worst} checking={checkingAge} />
                {worst.findings.length > 0 ? (
                  <>
                    <h3 className={styles.checksTitle}>{worst.level === "danger" || worst.level === "warning" ? "引っかかったところ" : "ひとこと"}</h3>
                    <Findings item={worst} />
                  </>
                ) : null}
                {checkingAge ? <p className={styles.checking}>ドメインの登録日を調べています…</p> : null}
              </div>
            </div>

            {shouldAskFamily(result) ? <FamilyCheck result={result} /> : null}

            {others.length > 0 ? (
              <div className={styles.others}>
                <h2 className={styles.othersTitle}>ほかに見つけたもの</h2>
                <ul className={styles.otherList}>
                  {others.map((item, index) => (
                    <li key={`${index}-${item.display}`} className={styles.other} data-level={item.level}>
                      <details>
                        <summary className={styles.otherSummary}>
                          <span className={styles.otherLevel}>{levelLabel[item.level]}</span>
                          <span className={styles.otherName} translate="no">
                            {localPart(item)}
                            {item.hostname || item.display}
                          </span>
                          <span className={styles.otherReason}>{item.findings.find((f) => f.level !== "info")?.title ?? item.checks.find((c) => c.state === "ok")?.result ?? item.findings[0]?.title}</span>
                        </summary>
                        <div className={styles.otherBody}>
                          <Dissected item={item} />
                          <Checks item={item} checking={checkingAge} />
                          <Findings item={item} />
                        </div>
                      </details>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        ) : null}
      </div>

      <footer className={styles.footer}>
        <p>
          ※ 文字の形と、公開されている一覧・ドメインの登録日から、よくある偽装の手口を探す簡易チェックです。行き先のページは開かず、ウイルスも調べていません。「怪しい点なし」は、確かめた項目で手口が見つからなかったという意味で、安全の保証ではありません。
        </p>
        <p>
          照らし合わせ: JPCERT/CC フィッシングURL一覧{through ? `（〜${through}）` : "（未取り込み）"}、よく使われているドメイン: Tranco。ドメインの登録日: 各登録機関の RDAP・JPRS WHOIS。
        </p>
      </footer>
    </main>
  );
}
