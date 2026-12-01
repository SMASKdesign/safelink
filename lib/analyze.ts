// 1つのリンクか送信元アドレスを判定する。ネットにはつながない純粋な関数。
// 外で調べた結果（JPCERT の一覧・ドメインの登録日・文面の急かし言葉）は ctx で受け取る。
// 方針: 引っかからなかった＝安全、とは言わない。知らないドメインは「判断材料なし」。

import { domainToUnicode } from "node:url";
import { parse } from "tldts";
import { brands, freeMailDomains, otherKnownDomains, type Brand } from "./brands.ts";

export type Level = "danger" | "warning" | "unknown" | "known";
export type FindingLevel = "danger" | "warning" | "info";

export type Finding = { level: FindingLevel; title: string; detail: string };

export type Target =
  | { kind: "URL"; value: string }
  | { kind: "メール"; address: string; displayName: string };

export type Context = {
  // JPCERT/CC の一覧に、このホスト名そのもの（host）か、同じドメインの別のホスト（domain）が載っていた
  reported?: { match: "host" | "domain"; month: string };
  // ドメインの登録日。null は調べたが分からなかった。undefined はまだ調べていない
  registered?: string | null;
  // 一緒に貼られた文面に入っていた、急がせる言葉
  urgent?: string[];
  // 多くの人が使っているドメイン（Tranco の上位）。会社名の入った関連サイトなどを偽物と言い切らないために使う
  popular?: boolean;
  // JPCERT/CC の一覧と照らし合わせたか（一覧が取り込まれていれば true）
  listChecked?: boolean;
  now?: Date;
};

export type Part = {
  text: string;
  role: "sub" | "owner" | "suffix";
  note: string;
  tone: "bad" | "warn" | "plain" | "good";
};

export type Check = {
  label: string;
  result: string;
  state: "ok" | "warn" | "ng" | "unknown";
};

export type ScanResult = {
  level: Level;
  kind: "URL" | "メール" | "不明";
  display: string;
  hostname: string;
  // JPCERT の一覧と照らす単位。調べないものは ""
  domain: string;
  // 登録日を調べる単位。調べないものは ""
  registrable: string;
  // ドメインを持ち主・飾り・末尾に分けたもの（画面で大きく分解して見せる）
  parts: Part[];
  // 確かめた項目と、その結果（通ったものも含む）
  checks: Check[];
  findings: Finding[];
};

const DANGER = 50;
const WARNING = 20;

const shortenerHosts = new Set(["bit.ly", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd", "buff.ly", "x.gd", "t.ly", "qr.paps.jp", "me-qr.com"]);

// 2026年1〜9月の JPCERT/CC の一覧で、普通のサイト（Tranco 10万位より下）より8倍以上多く出た末尾。
// help 204倍、cfd 26倍、top 16倍、study 13倍、asia 12倍、cn 11倍、club 10倍。xyz や vip は普通のサイトのほうが多かったので入れない。
const abusedTlds = new Set(["help", "cfd", "top", "study", "asia", "cn", "club"]);

const lureWords = ["login", "signin", "verify", "account", "secure", "update", "password", "confirm", "payment", "unlock", "suspend", "auth"];

const ipv4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const privateIpv4 = /^(?:10\.|127\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/;
const scriptScheme = /^(?:javascript|data|vbscript|file|blob):/i;
// 登記のある会社・団体しか取れない .jp
const jpOrgSuffix = /\.(?:co|or|ne|go|lg|ac|ed|gr)\.jp$/;
const fakeSuffix =/\.(?:co|ne|or|go|ac|ed|lg)\.jp[-.]|\.com-/;

const DAY = 24 * 60 * 60 * 1000;

function onDomain(hostname: string, domain: string) {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

function officialBrand(hostname: string) {
  return brands.find((brand) => brand.domains.some((d) => onDomain(hostname, d)));
}

// 誰でもページを置ける場所（github.io、web.app、s3.amazonaws.com など）。公開サフィックス一覧の「私的」な部分
function isHosted(hostname: string) {
  const info = parse(hostname, { allowPrivateDomains: true });
  return Boolean(info.isPrivate) || (!info.domain && Boolean(info.publicSuffix) && hostname.split(".").length > 2);
}

export function isKnownHost(hostname: string) {
  if (isHosted(hostname)) return false;
  return Boolean(officialBrand(hostname)) || otherKnownDomains.some((d) => onDomain(hostname, d));
}

// amaz0n / pay-pal / rnicrosoft のような「見た目が近い」書き方を元の綴りに寄せる
function skeleton(text: string) {
  return text
    .toLowerCase()
    .replace(/[-_.]/g, "")
    .replace(/rn/g, "m")
    .replace(/vv/g, "w")
    .replace(/0/g, "o")
    .replace(/1/g, "l")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/5/g, "s")
    .replace(/7/g, "t");
}

// lookalike: 綴りそのものではなく、似せた綴り（amaz0n、rnicrosoft）で一致した
function impersonatedBrand(text: string): { brand: Brand; lookalike: boolean } | undefined {
  const plain = text.toLowerCase().replace(/[-_.]/g, "");
  const tokens = text.toLowerCase().split(/[-_.]+/).filter(Boolean);
  // 区切りの頭ごとに、そこから後ろを詰めた文字列（eki-net-help → "ekinethelp", "nethelp", "help"）
  const heads = tokens.map((_, i) => tokens.slice(i).join(""));
  const shapes = heads.map(skeleton);
  for (const brand of orderedBrands) {
    if (brand.except?.some((e) => plain.includes(e))) continue;
    if (brand.words?.some((w) => heads.some((h) => h.startsWith(w))) || brand.tokens?.some((t) => tokens.includes(t))) {
      return { brand, lookalike: false };
    }
    if (!brand.common && brand.words?.some((w) => shapes.some((h) => h.startsWith(w)))) return { brand, lookalike: true };
  }
  return undefined;
}

// 紛れにくい名前を先に見る（"apple" より "icloud" を優先）
const orderedBrands = [...brands].sort((a, b) => Number(Boolean(a.common)) - Number(Boolean(b.common)));

// google.de や amazon.co.za のように、会社名そのもの＋国の末尾。登録表にない国別の公式ドメインのことが多い
function sameNameOtherCountry(hostname: string) {
  const name = parse(hostname).domainWithoutSuffix ?? "";
  return brands.find((brand) => !brand.common && brand.domains.some((d) => parse(d).domainWithoutSuffix === name));
}

const cyrillicOrGreek = /[Ͱ-ϿЀ-ӿ]/;
const latin = /[a-z]/;
// 英字と見分けのつかないロシア文字・ギリシャ文字
const lookalikeOnly = /^[аеорсухіјѕԁԛԝаеіοрстухοαρυεі\-0-9]+$/;

// xn-- の名前を元の文字に戻し、英字と似た文字の混ぜ込み（аpple）だけを危険とする。日本語やタイ語のドメインは普通にある
function confusableLabel(hostname: string) {
  for (const label of hostname.split(".")) {
    if (!label.startsWith("xn--")) continue;
    const text = domainToUnicode(label);
    if ((latin.test(text) && cyrillicOrGreek.test(text)) || lookalikeOnly.test(text)) return text;
  }
  return "";
}

// 公式ドメインの綴りのすぐ後ろに続きがある（kuronekoyamato.co.jp.xxx.com / pairs.lvnorbix.com）
function officialSpellingWithTail(hostname: string) {
  for (const brand of brands) {
    for (const d of brand.domains) {
      if (!d.includes(".")) continue;
      const at = hostname.indexOf(d);
      if (at === -1) continue;
      const before = at === 0 || hostname[at - 1] === ".";
      const after = hostname.slice(at + d.length);
      if (before && after && !onDomain(hostname, d)) return { brand, domain: d };
    }
  }
  return undefined;
}

const vowels = /[aeiou]/g;

// でたらめに作った文字列らしい1語（yqspzy / 7v1161ea / 1305635）
function looksRandom(label: string) {
  if (label.length < 5 || label.startsWith("xn--") || label.includes("-")) return false;
  if (/^\d{6,}$/.test(label)) return true;
  const letters = label.replace(/\d/g, "");
  const digits = label.length - letters.length;
  const switches = (label.match(/\d\D|\D\d/g) ?? []).length;
  if (digits >= 2 && switches >= 3 && label.length >= 6) return true;
  const vowelCount = (letters.match(vowels) ?? []).length;
  if (letters.length >= 6 && vowelCount / letters.length < 0.17) return true;
  if (letters.length === 5 && vowelCount === 0) return true;
  return false;
}

// ドメインを「持ち主が自由に付ける飾り」「本当の持ち主」「末尾」に分ける
export function dissect(hostname: string): Part[] {
  if (!hostname || ipv4.test(hostname) || hostname.startsWith("[")) return [];
  const info = parse(hostname, { allowPrivateDomains: true });
  const hosted = isHosted(hostname);
  const known = isKnownHost(hostname);
  const official = known ? officialBrand(hostname) : undefined;
  const sub = info.subdomain ?? "";
  const owner = info.domainWithoutSuffix ?? "";
  const suffix = info.publicSuffix ?? "";
  const show = (text: string) => domainToUnicode(text) || text;
  const parts: Part[] = [];

  if (sub) {
    const borrowed = known ? undefined : impersonatedBrand(sub);
    parts.push({
      text: `${show(sub)}.`,
      role: "sub",
      note: borrowed ? `${borrowed.brand.name}の名前を借りた飾り` : "持ち主が自由に付ける部分",
      tone: borrowed ? "bad" : "plain",
    });
  }

  if (owner) {
    const mixed = known || hosted ? undefined : impersonatedBrand(owner);
    parts.push({
      text: `${show(owner)}.`,
      role: "owner",
      note: known ? `公式（${official?.name ?? "よく知られたドメイン"}）` : hosted ? "借り手が付けた名前" : mixed ? `本当の持ち主（${mixed.brand.name}ではない）` : "本当の持ち主",
      tone: known ? "good" : mixed ? "bad" : hosted ? "warn" : "plain",
    });
  }

  if (suffix) {
    const tld = suffix.split(".").at(-1) ?? "";
    parts.push({
      text: show(suffix),
      role: "suffix",
      note: hosted ? "誰でも借りられる場所" : !known && abusedTlds.has(tld) ? "詐欺で多い末尾" : "末尾",
      tone: hosted || (!known && abusedTlds.has(tld)) ? "warn" : "plain",
    });
  }
  return parts;
}

function ageInDays(registered: string, now: Date) {
  const t = Date.parse(registered);
  return Number.isNaN(t) ? null : Math.floor((now.getTime() - t) / DAY);
}

type Scored = { score: number; findings: Finding[] };

function add(s: Scored, points: number, level: FindingLevel, title: string, detail: string) {
  s.score += points;
  s.findings.push({ level, title, detail });
}

// URL とメールの両方で使う、ドメイン名そのものの点検
function inspectHost(hostname: string, s: Scored, ctx: Context) {
  const info = parse(hostname, { allowPrivateDomains: true });

  const confusable = confusableLabel(hostname);
  if (confusable) {
    add(s, 50, "danger", "英字に似せた別の文字が混ざっています",
      `「${confusable}」には、英字そっくりのロシア文字やギリシャ文字が入っています。本物そっくりに見せる典型的な手口です。`);
  } else if (hostname.split(".").some((label) => label.startsWith("xn--"))) {
    s.findings.push({ level: "info", title: `日本語などの文字のドメインです（${domainToUnicode(hostname)}）`, detail: "英字以外のドメインはふつうにあります。名前が本物の会社と合っているかは自分で確かめてください。" });
  }

  if (isKnownHost(hostname)) return;

  const hosted = isHosted(hostname);
  const sibling = hosted ? undefined : sameNameOtherCountry(hostname);
  if (sibling) {
    s.findings.push({ level: "info", title: `${sibling.name}の国別のドメインと同じ形です`, detail: `「${hostname}」は登録表にありませんが、${sibling.name}の別の国のドメインの可能性が高い形です。日本の利用者に届く連絡でこのドメインが使われるのは珍しいので、念のため公式アプリから確かめてください。` });
    return;
  }

  const tail = officialSpellingWithTail(hostname);
  if (tail) {
    add(s, 50, "danger", `「${tail.domain}」の後ろに続きがあります`,
      `本当の持ち主はいちばん右の部分です。「${tail.domain}」で始まっていても、${tail.brand.name}のサイトではありません。`);
  } else if (fakeSuffix.test(hostname)) {
    add(s, 45, "danger", "「.co.jp」や「.com」の後ろに続きがあります",
      "本当の持ち主はいちばん右の部分です。「〜.co.jp-xxxx.top」は .co.jp のサイトではありません。");
  }

  // 無料の置き場所（github.io、web.app、duckdns.org など）では、その会社の名前は見ない。中の人が付けた部分だけ見る
  const ownPart = hosted
    ? [info.subdomain, info.domainWithoutSuffix].filter(Boolean).join(".")
    : hostname.slice(0, Math.max(0, hostname.length - (info.publicSuffix?.length ?? 0) - 1));

  const hit = tail ? undefined : impersonatedBrand(ownPart);
  const brand = hit?.brand;
  if (hit?.lookalike && brand) {
    add(s, 50, "danger", `${brand.name}に似せた綴りのドメインです`,
      `「${ownPart}」は、数字や文字の入れ替えで${brand.name}に見せかけた名前です。公式ドメインは ${brand.domains.slice(0, 3).join("、")} などです。`);
  } else if (brand && !hosted && jpOrgSuffix.test(hostname)) {
    s.findings.push({ level: "info", title: `${brand.name}の名前を含む .${info.publicSuffix} のドメインです`,
      detail: `「.${info.publicSuffix}」は、日本で登記された会社や団体しか登録できません。登録表にない関連会社の可能性があります。${brand.name}を名乗る連絡から来たなら、公式アプリから確かめてください。` });
  } else if (brand && ctx.popular) {
    s.findings.push({ level: "info", title: `${brand.name}の名前を含む、よく使われているドメインです`,
      detail: `登録表の公式ドメインではありませんが、多くの人が訪れているサイトです。関連会社や提携先の可能性があります。${brand.name}を名乗る連絡から来たなら、公式アプリから確かめてください。` });
  } else if (brand && !brand.common) {
    add(s, 50, "danger", `${brand.name}の名前を使った別のドメインです`,
      `登録してある${brand.name}の公式ドメイン（${brand.domains.slice(0, 4).join("、")}${brand.domains.length > 4 ? " など" : ""}）ではありません。公式の別ドメインの可能性もあるので、必ず公式アプリかブックマークから確かめてください。`);
  } else if (brand) {
    add(s, 20, "warning", `「${(brand.tokens ?? brand.words ?? [""])[0]}」を含む別のドメインです`,
      `${brand.name}とは無関係の普通の言葉の場合もありますが、${brand.name}を名乗る連絡から来たなら偽物を疑ってください。`);
  }

  if (hosted) {
    add(s, 20, "warning", "誰でも無料で作れる場所のページです",
      `「${info.publicSuffix}」は、申し込めば誰でもページを置ける場所です。会社がログインや支払いをここに案内することはまずありません。`);
  }

  // ここから下は弱い手がかり。よく使われているドメインには当てない
  if (ctx.popular) return;

  const tld = info.publicSuffix?.split(".").at(-1) ?? "";
  if (abusedTlds.has(tld)) {
    add(s, 20, "warning", `末尾が「.${tld}」です`, "安く大量に取れるため、詐欺サイトでよく使われる末尾です。これだけで危険とは限りません。");
  }

  // でたらめな名前は、それだけでは「注意」にしない（普通のサイトでも略語の名前は多い）。ほかの手がかりと重なったときだけ効く
  const randomLabel = ownPart.split(".").find(looksRandom);
  if (randomLabel) {
    add(s, 15, "warning", "でたらめな文字列の名前です",
      `「${randomLabel}」のような意味のない名前は、使い捨ての偽サイトによく使われます。`);
  }
}

function inspectContext(s: Scored, ctx: Context, known: boolean, hostname: string, kind: Target["kind"]) {
  if (ctx.reported) {
    if (ctx.reported.match === "host") {
      add(s, 60, "danger", "JPCERT/CC に偽サイトとして報告されています",
        `このホスト名は ${ctx.reported.month} にフィッシングサイトとして確認されています。`);
    } else {
      add(s, 30, "warning", "同じドメインで偽サイトが報告されています",
        `${ctx.reported.month} に、このドメインの別の名前でフィッシングサイトが確認されています。乗っ取られている可能性があります。`);
    }
  }

  if (ctx.registered) {
    const days = ageInDays(ctx.registered, ctx.now ?? new Date());
    // 見本（偽サイト101件・普通のサイト97件）: 登録30日未満は偽サイト25%・普通のサイト0%、1年未満は76%・13%
    const age = days === null ? "" : days < 30 ? `${Math.max(days, 0)}日` : `${Math.max(1, Math.round(days / 30))}か月`;
    if (days !== null && days < 365 && jpOrgSuffix.test(hostname)) {
      // .co.jp などは登記のある会社しか取れず、偽サイトにはまず使われない。新しい会社のサイトを疑わない
      s.findings.push({ level: "info", title: `ドメインが登録されて${age}です（.${hostname.split(".").slice(-2).join(".")}）`,
        detail: "新しいドメインですが、登記のある会社や団体しか登録できない種類なので、これだけで疑う理由にはなりません。" });
    } else if (days !== null && days < 30) {
      // 30日未満だけで「注意」。ほかの手がかりが1つでも重なれば「危険」
      add(s, 35, "warning", `ドメインが登録されて${age}です`,
        "偽サイトは作ってすぐ使い捨てられるため、登録したばかりのドメインは強い手がかりです。開いたばかりのお店のこともあるので、送り主に心当たりがあるか確かめてください。");
    } else if (days !== null && days < 365) {
      // 1年未満は、それだけでは「注意」にしない（普通のサイトでも1割ほどある）。ほかの手がかりと重なったときだけ効く
      add(s, 15, "warning", `ドメインが登録されて${age}です`, "偽サイトの多くは、登録から1年たたないドメインを使います。これだけでは疑いませんが、ほかの手がかりと重なると注意に上げます。");
    } else if (days !== null) {
      s.findings.push({ level: "info", title: `ドメインの登録は${Math.floor(days / 365) || 1}年以上前です`, detail: "古いドメインでも、乗っ取られて偽サイトが置かれることはあります。" });
    }
  } else if (ctx.registered === null) {
    s.findings.push({ level: "info", title: "ドメインの登録日は確かめられませんでした", detail: "登録情報を公開していない末尾か、問い合わせ先が応答しませんでした。" });
  }

  if (ctx.urgent?.length && !known) {
    add(s, 20, "warning", kind === "メール" ? "急がせる文面が、知らないドメインから届いています" : "急がせる文面に、知らないドメインのリンクです",
      `文面に「${ctx.urgent.slice(0, 3).join("」「")}」とあります。期限や停止で急がせるのは、偽の連絡の決まった型です。`);
  }
}

function scanUrl(value: string, s: Scored, ctx: Context) {
  if (scriptScheme.test(value)) {
    add(s, 100, "danger", "Webページではないリンクです", "javascript: や data: で始まるリンクは、開いた瞬間に中身が実行・表示されます。開かないでください。");
    return "";
  }

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    return null;
  }

  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  // 「hello」のような1語だけの入力は、危険かどうか以前に URL として読めない
  if (!hostname || (!hostname.includes(".") && !hostname.startsWith("["))) return null;

  const local = ipv4.test(hostname) && privateIpv4.test(hostname);
  if (url.protocol === "http:") {
    if (!local) add(s, 20, "warning", "暗号化されていません", "http: の接続は途中で中身を見られたり書き換えられたりします。入力をともなうページなら使わないでください。");
  } else if (url.protocol !== "https:") {
    add(s, 20, "warning", `「${url.protocol}」のリンクです`, "普通のWebページではありません。何が開くか分からないなら開かないでください。");
  }

  if (url.username || url.password) {
    add(s, 50, "danger", "「@」の前に飾りの名前があります", `URL の「@」より前は飾りで、実際に開くのは「${hostname}」です。有名サイトに見せかける手口です。`);
  }

  if (local) {
    s.findings.push({ level: "info", title: "家や会社の中の機器の住所です", detail: "ルーターの設定画面などで使う、外からは届かない住所です。メールで届いたなら送り主に確かめてください。" });
    return hostname;
  }
  if (ipv4.test(hostname) || hostname.startsWith("[")) {
    add(s, 50, "danger", "数字だけの住所（IPアドレス）です", "ちゃんとした会社のログイン画面などが、ドメイン名なしで案内されることはまずありません。");
    return hostname;
  }

  if (shortenerHosts.has(hostname)) {
    add(s, 20, "warning", "短縮URLです", "本当の行き先が見えません。送り主に元のURLを聞くか、開かずに公式サイトから探してください。");
  }

  inspectHost(hostname, s, ctx);

  if (!isKnownHost(hostname)) {
    if (hostname.split(".").length > 4) {
      add(s, 10, "warning", "区切りがとても多いドメインです", "左側に有名な名前を並べて、本当の持ち主（右端）を見えにくくする手口があります。");
    }
    const path = `${hostname}${url.pathname}${url.search}`.toLowerCase();
    const lures = lureWords.filter((word) => path.includes(word));
    if (lures.length) {
      add(s, 10, "warning", "ログインや確認を急がせる言葉があります", `（${lures.slice(0, 3).join("、")}）知らないドメインでパスワードやカード番号を入れないでください。`);
    }
  }

  return hostname;
}

function scanEmail(displayName: string, address: string, s: Scored, ctx: Context) {
  const hostname = address.slice(address.lastIndexOf("@") + 1).toLowerCase();
  inspectHost(hostname, s, ctx);

  const claimed = displayName ? impersonatedBrand(displayName.replace(/\s+/g, ""))?.brand ?? brandByJapaneseName(displayName) : undefined;
  if (claimed && !claimed.common && !claimed.domains.some((d) => onDomain(hostname, d))) {
    add(s, 50, "danger", "名乗っている名前と送信元が合いません",
      `表示名は「${displayName}」なのに、送信元は${claimed.name}の公式ドメインではありません${freeMailDomains.has(hostname) ? "（誰でも作れるフリーメール）" : ""}。`);
  }

  return hostname;
}

function brandByJapaneseName(text: string) {
  const plain = text.replace(/\s/g, "");
  return brands.find((brand) => !brand.common && /[^\x00-\x7f]/.test(brand.name) && plain.includes(brand.name.replace(/カード$/, "")));
}

// JPCERT の一覧と照らす単位。無料の置き場所では、借り手ごとの名前（xxx.github.io）
export function listDomain(hostname: string) {
  if (!hostname || ipv4.test(hostname) || hostname.startsWith("[") || isKnownHost(hostname)) return "";
  return parse(hostname, { allowPrivateDomains: true }).domain ?? "";
}

// 登録日を調べる単位（example.co.jp）。無料の置き場所は、置き場所の会社の登録日になってしまうので調べない
export function registrableDomain(hostname: string) {
  if (!listDomain(hostname) || isHosted(hostname)) return "";
  return parse(hostname).domain ?? "";
}

export function analyzeTarget(target: Target, ctx: Context = {}): ScanResult {
  const s: Scored = { score: 0, findings: [] };
  const display = target.kind === "URL" ? target.value : target.displayName ? `${target.displayName} <${target.address}>` : target.address;

  const hostname = target.kind === "URL" ? scanUrl(target.value, s, ctx) : scanEmail(target.displayName, target.address, s, ctx);

  if (hostname === null) {
    return {
      level: "unknown",
      kind: "不明",
      display,
      hostname: "",
      domain: "",
      registrable: "",
      parts: [],
      checks: [],
      findings: [{ level: "info", title: "URLやメールアドレスとして読み取れませんでした", detail: "途中の空白や、コピーの取りこぼしがないか確かめてください。" }],
    };
  }

  const known = isKnownHost(hostname);
  inspectContext(s, ctx, known, hostname, target.kind);

  const level: Level = s.score >= DANGER ? "danger" : s.score >= WARNING ? "warning" : known ? "known" : "unknown";

  if (level === "known") {
    s.findings.push(
      target.kind === "メール"
        ? { level: "info", title: "公式ドメインと一致しますが、送信元は偽れます", detail: "差出人欄は書き換えられるので、これだけで本物とは言えません。リンクは押さず、公式アプリから確かめてください。" }
        : { level: "info", title: "登録してある公式ドメインです", detail: "それでも、メールやSMSのリンクから開くより、公式アプリやブックマークから開くほうが確実です。" },
    );
  }

  // 強い手がかりを上に（同じ強さの中では見つけた順）
  const order: Record<FindingLevel, number> = { danger: 0, warning: 1, info: 2 };
  const findings = s.findings.toSorted((a, b) => order[a.level] - order[b.level]);
  const checks = buildChecks(target, hostname, findings, ctx, known);

  return { level, kind: target.kind, display, hostname, domain: listDomain(hostname), registrable: registrableDomain(hostname), parts: dissect(hostname), checks, findings };
}

// 所見の題から、どの項目の話かを分ける（題は上の add で付けたもの）
type Topic = "name" | "list" | "age" | "https" | "place" | "text";
function topicOf(title: string): Topic | undefined {
  if (/JPCERT|同じドメインで偽サイト/.test(title)) return "list";
  if (/^ドメインが登録/.test(title)) return "age";
  if (/暗号化|」のリンクです$/.test(title)) return "https";
  if (/急がせる/.test(title)) return "text";
  if (/無料で作れる|末尾が|でたらめ|短縮URL|IPアドレス|区切りがとても|Webページではない/.test(title)) return "place";
  if (/似せ|続きがあります|名前を使った|を含む別のドメイン|飾りの名前|名乗っている/.test(title)) return "name";
  return undefined;
}

// 「確かめたこと」の一覧。引っかかったものだけでなく、通ったものも見せて、判断の材料にする
function buildChecks(target: Target, hostname: string, findings: Finding[], ctx: Context, known: boolean): Check[] {
  const hit = (topic: Topic) => findings.filter((f) => f.level !== "info" && topicOf(f.title) === topic);
  const worst = (topic: Topic): Check["state"] => (hit(topic).some((f) => f.level === "danger") ? "ng" : hit(topic).length ? "warn" : "ok");
  const checks: Check[] = [];
  const ip = ipv4.test(hostname) || hostname.startsWith("[");

  if (known) {
    const official = officialBrand(hostname);
    checks.push({ label: "公式ドメイン", result: official ? `登録してある${official.name}のドメイン` : "よく知られたドメイン", state: "ok" });
  }

  const name = worst("name");
  checks.push({
    label: "会社名や似た綴りの偽装",
    result: name === "ok" ? "見つからない" : hit("name")[0].title,
    state: name,
  });

  if (!known && !ip) {
    const list = worst("list");
    checks.push({
      label: "JPCERT/CC の偽サイト一覧",
      result: list !== "ok" ? hit("list")[0].title : ctx.listChecked ? "載っていない" : "調べていない",
      state: list !== "ok" ? list : ctx.listChecked ? "ok" : "unknown",
    });
  }

  if (registrableDomain(hostname)) {
    const days = ctx.registered ? ageInDays(ctx.registered, ctx.now ?? new Date()) : null;
    const jpOrg = jpOrgSuffix.test(hostname);
    const when = ctx.registered ? `${ctx.registered.slice(0, 4)}年${Number(ctx.registered.slice(5, 7))}月` : "";
    const ago = days === null ? "" : days >= 365 ? `${Math.floor(days / 365)}年前` : days >= 30 ? `${Math.round(days / 30)}か月前` : `${Math.max(days, 0)}日前`;
    checks.push({
      label: "ドメインの登録日",
      result: ctx.registered === undefined ? "調べています" : ctx.registered === null ? "分からなかった" : `${when}（${ago}）`,
      state: ctx.registered === undefined || ctx.registered === null ? "unknown" : worst("age") === "ok" ? "ok" : jpOrg ? "ok" : worst("age"),
    });
  }

  if (jpOrgSuffix.test(hostname) && !isHosted(hostname)) {
    checks.push({ label: "ドメインの種類", result: `登記のある会社・団体しか取れない .${hostname.split(".").slice(-2).join(".")}`, state: "ok" });
  }

  if (target.kind === "URL" && !ip) {
    const https = worst("https");
    checks.push({ label: "通信の暗号化", result: https === "ok" ? "https で暗号化されている" : hit("https")[0].title, state: https });
  }

  if (!known) {
    const place = worst("place");
    checks.push({ label: "置き場所・末尾", result: place === "ok" ? "怪しい形はない" : hit("place")[0].title, state: place });
  }

  if (ctx.popular && !known) checks.push({ label: "使われ方", result: "多くの人が訪れているドメイン", state: "ok" });

  if (ctx.urgent?.length) {
    checks.push({ label: "文面", result: `急がせる言い回し（${ctx.urgent.join("・")}）`, state: known ? "warn" : worst("text") === "ok" ? "warn" : worst("text") });
  }

  return checks;
}
