// スクショから読み取った文字を、判定にかけやすい形に整える（純粋な関数）。
//   ・日本語の字の間に入る余計な空白を消す（「お 客 様」→「お客様」）
//   ・SMS の吹き出しで折り返された URL をつなぐ（「https://xx-eki-」+「net.help/login」）

const wide = "[^\\x00-\\x7f]";
const urlChar = /[a-z0-9\-._~:/?#\[\]@!$&'()*+,;=%]/i;

function joinWrappedUrls(lines: string[]) {
  const out: string[] = [];
  let inUrl = false;
  for (const line of lines) {
    const prev = out.at(-1);
    // 前の行が URL の途中で終わり、この行が空白なしの英数字で始まるならつなぐ
    if (prev !== undefined && inUrl && /^[a-z0-9\-._~/?#=&%]+/i.test(line) && urlChar.test(prev.at(-1) ?? "")) {
      out[out.length - 1] = prev + line;
    } else {
      out.push(line);
    }
    const last = out.at(-1) ?? "";
    const tail = last.slice(last.lastIndexOf(" ") + 1);
    inUrl = /(?:https?:\/\/|www\.)\S*$/i.test(tail) || /^[a-z0-9-]+(?:\.[a-z0-9-]+)*-$/i.test(tail);
  }
  return out;
}

export function cleanOcrText(raw: string) {
  const lines = raw
    .normalize("NFKC")
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(new RegExp(`(${wide})\\s+(?=${wide})`, "g"), "$1")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter(Boolean);
  return joinWrappedJapanese(joinWrappedUrls(lines)).join("\n");
}

// 吹き出しの折り返しで切れた日本語の文（「停止さ」+「れています」）をつなぐ。
// 「至急」「利用停止」のような言い回しが行をまたいで見つからなくなるのを防ぐ
function joinWrappedJapanese(lines: string[]) {
  const out: string[] = [];
  for (const line of lines) {
    const prev = out.at(-1);
    const endsWide = prev !== undefined && new RegExp(`${wide}$`).test(prev) && !/[。！？!?」』）)]$/.test(prev);
    if (endsWide && new RegExp(`^${wide}`).test(line)) out[out.length - 1] = prev + line;
    else out.push(line);
  }
  return out;
}
