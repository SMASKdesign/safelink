"use client";

// 怪しい点があったら、一度止まって家族に確かめる。
// こちらから何かを送ることはしない。端末の「共有」か「コピー」で、本人が家族に送る。

import { useEffect, useRef, useState } from "react";
import type { CheckResult } from "@/lib/check.ts";
import { familyMessage } from "@/lib/family.ts";
import Chara from "./Chara.tsx";
import styles from "./checker.module.css";

const stops = ["リンクは押さない", "返信も電話もしない", "カード番号・暗証番号・お金は渡さない"];

export default function FamilyCheck({ result }: { result: CheckResult }) {
  const text = familyMessage(result);
  const [canShare, setCanShare] = useState(false);
  const [status, setStatus] = useState({ text: "", ok: true });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // 共有の画面があるか（スマホや一部のPC）は、表示のあとで確かめる
  useEffect(() => {
    setCanShare(typeof navigator.share === "function");
  }, []);

  const report = (text: string, ok: boolean) => {
    clearTimeout(timer.current);
    setStatus({ text: "", ok });
    requestAnimationFrame(() => setStatus({ text, ok }));
    timer.current = setTimeout(() => setStatus({ text: "", ok: true }), 6000);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      report("コピーしました。LINE やメールに貼り付けて、家族に送ってください。", true);
    } catch {
      report("コピーできませんでした。上の文面を長押し（PC はクリック）して選び、コピーしてください。", false);
    }
  };

  const share = async () => {
    try {
      await navigator.share({ text });
    } catch (error) {
      // 共有の画面を自分で閉じたときは何も言わない
      if ((error as Error).name !== "AbortError") report("送る画面を開けませんでした。「文面をコピー」から送ってください。", false);
    }
  };

  return (
    <section aria-labelledby="family-title" className={styles.family}>
      <Chara mood="family" className={styles.familyChara} />
      <div className={styles.familyBody}>
        <h2 id="family-title" className={styles.familyTitle}>
          ちょっと待って。家族に確かめよう
        </h2>
        <p className={styles.familyLead}>急がせる連絡ほど、一人で決めないのがいちばんの守りです。返事をする前に、家族か身近な人に見てもらいましょう。</p>
        <ul className={styles.stops}>
          {stops.map((stop) => (
            <li key={stop}>{stop}</li>
          ))}
        </ul>

        <p className={styles.messageLabel} id="family-message-label">
          家族に送る文面{result.items.some((item) => item.level === "danger" || item.level === "warning") ? "（リンクは押せない形にしてあります）" : ""}
        </p>
        <pre className={styles.message} aria-labelledby="family-message-label">
          {text}
        </pre>

        <div className={styles.familyActions}>
          {canShare ? (
            <button type="button" className={styles.submit} onClick={share}>
              家族に送る（LINE など）
            </button>
          ) : null}
          <button type="button" className={canShare ? styles.secondary : styles.submit} onClick={copy}>
            文面をコピー
          </button>
          <span role="status" className={styles.copyStatus} data-ok={status.ok}>
            {status.text}
          </span>
        </div>
      </div>
    </section>
  );
}
