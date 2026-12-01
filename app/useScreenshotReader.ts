"use client";

// スクショの文字を、この端末の中で読み取る（tesseract.js）。画像はどこにも送らない。
// 読み取りの部品（約60KB＋日本語のデータ十数MB）は、画像が来たときに初めて読み込む。

import { useRef, useState } from "react";
import { cleanOcrText } from "@/lib/ocrText.ts";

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

export function useScreenshotReader(onText: (text: string, image: string) => void) {
  const [state, setState] = useState<ReadState>({ phase: "idle" });
  const busy = useRef(false);

  const read = async (file: File) => {
    if (busy.current) return;
    if (!file.type.startsWith("image/")) {
      setState({ phase: "failed", message: "画像ではないファイルです。スクリーンショットの画像を選んでください。" });
      return;
    }
    busy.current = true;
    const image = URL.createObjectURL(file);
    setState({ phase: "reading", step: "読み取りの準備をしています", progress: null });
    try {
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker(["jpn", "eng"], 1, {
        logger: (m: { status: string; progress: number }) => {
          setState({
            phase: "reading",
            step: stepName[m.status] ?? "読み取りの準備をしています",
            progress: m.status === "recognizing text" ? m.progress : null,
          });
        },
      });
      try {
        const { data } = await worker.recognize(file);
        const text = cleanOcrText(data.text);
        if (!text) {
          URL.revokeObjectURL(image);
          setState({ phase: "failed", message: "文字が読み取れませんでした。文面が大きく写ったスクリーンショットで試してください。" });
          return;
        }
        setState({ phase: "idle" });
        onText(text, image);
      } finally {
        await worker.terminate();
      }
    } catch {
      URL.revokeObjectURL(image);
      setState({ phase: "failed", message: "読み取りに失敗しました。通信が切れていないか確かめて、もう一度試してください（初回は日本語のデータを読み込みます）。" });
    } finally {
      busy.current = false;
    }
  };

  return { state, read };
}
