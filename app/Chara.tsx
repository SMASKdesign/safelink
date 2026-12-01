// SMASK のキャラクター（犬のドラ、猫のシュン）。判定でポーズが変わる。
//   危ない: ドラが手を出して盾で止める / 注意: シュンがベルを鳴らす
//   判断材料なし: ドラが虫めがねで見ている / 公式: ドラが親指を立てる
//   家族に確かめる: シュンがヘッドセットで取り次ぐ
// 判定の言葉は見出しにあるので、絵は読み上げから外す（alt=""）。

import Image, { type StaticImageData } from "next/image";
import type { Level } from "@/lib/analyze.ts";
import catBell from "./chara/cat-bell.webp";
import catReception from "./chara/cat-reception.webp";
import catWave from "./chara/cat-wave.webp";
import dogMagnifier from "./chara/dog-magnifier.webp";
import dogShield from "./chara/dog-shield.webp";
import dogThumbs from "./chara/dog-thumbs.webp";
import styles from "./chara.module.css";

type Mood = Level | "hello" | "family";

const poses: Record<Mood, StaticImageData> = {
  danger: dogShield,
  warning: catBell,
  unknown: dogMagnifier,
  known: dogThumbs,
  hello: catWave,
  // 家族に確かめる: シュンがヘッドセットで取り次ぐ
  family: catReception,
};

export default function Chara({ mood, className, priority }: { mood: Mood; className?: string; priority?: boolean }) {
  return (
    <Image
      key={mood}
      src={poses[mood]}
      alt=""
      aria-hidden="true"
      className={`${styles.chara} ${className ?? ""}`}
      data-mood={mood}
      sizes="(max-width: 560px) 120px, 220px"
      // 判定はボタンを押した直後に出る主役なので、遅れて読み込まない
      loading={priority ? undefined : "eager"}
      priority={priority}
    />
  );
}
