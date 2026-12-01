"use client";

// スクショの文字を、この端末の中で読み取る（tesseract.js）。画像はどこにも送らない。
// 読み取りの部品（約60KB＋日本語のデータ十数MB）は、画像が来たときに初めて読み込む。
// 長いやりとりは何枚かに分かれるので、まとめて選んだ画像を順に読み、1つの文面につなげる。

import { useRef, useState } from "react";
import { cleanOcrText } from "@/lib/ocrText.ts";

export const MAX_SHOTS = 5;

export type ReadState =
  | { phase: "idle" }
  | { phase: "reading"; step: string; progress: number | null }
  | { phase: "failed"; message: string };

const stepName: Record<string, string> = {
  "loading tesseract core": "読み取りの準備をしています",
  "initializing tesseract": "読み取りの準備をしています",
  "loading language traineddata": "日本語のデータを読み込んでいます（初回は少しかかります）",
  "initializing api": "読み取りの準備をしています",
  "recognizing text": "文字を読んでいます",
};

export function imagesIn(files: FileList | File[] | null | undefined) {
  return [...(files ?? [])].filter((file) => file.type.startsWith("image/"));
}

export function useScreenshotReader(onText: (text: string, images: string[], skipped: number) => void) {
  const [state, setState] = useState<ReadState>({ phase: "idle" });
  const busy = useRef(false);

  const read = async (picked: File[]) => {
    if (busy.current) return;
    const files = imagesIn(picked).slice(0, MAX_SHOTS);
    if (!files.length) {
      setState({ phase: "failed", message: "画像ではないファイルです。スクリーンショットの画像を選んでください。" });
      return;
    }
    const skipped = imagesIn(picked).length - files.length;
    busy.current = true;
    const images = files.map((file) => URL.createObjectURL(file));
    const release = () => images.forEach((url) => URL.revokeObjectURL(url));
    let index = 0;
    const which = () => (files.length > 1 ? `${index + 1}枚目（全${files.length}枚）の` : "");
    setState({ phase: "reading", step: "読み取りの準備をしています", progress: null });

    try {
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker(["jpn", "eng"], 1, {
        logger: (m: { status: string; progress: number }) => {
          const reading = m.status === "recognizing text";
          setState({
            phase: "reading",
            step: reading ? `${which()}文字を読んでいます` : (stepName[m.status] ?? "読み取りの準備をしています"),
            // 何枚かあるときは、全体のどこまで進んだかで見せる
            progress: reading ? (index + m.progress) / files.length : null,
          });
        },
      });
      try {
        const texts: string[] = [];
        for (index = 0; index < files.length; index++) {
          const { data } = await worker.recognize(files[index]);
          const text = cleanOcrText(data.text);
          if (text) texts.push(text);
        }
        if (!texts.length) {
          release();
          setState({ phase: "failed", message: "文字が読み取れませんでした。文面が大きく写ったスクリーンショットで試してください。" });
          return;
        }
        setState({ phase: "idle" });
        onText(texts.join("\n\n"), images, skipped);
      } finally {
        await worker.terminate();
      }
    } catch {
      release();
      setState({ phase: "failed", message: "読み取りに失敗しました。通信が切れていないか確かめて、もう一度試してください（初回は日本語のデータを読み込みます）。" });
    } finally {
      busy.current = false;
    }
  };

  return { state, read };
}
