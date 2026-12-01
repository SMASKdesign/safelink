// なりすましに使われやすい会社と、その公式ドメイン。
// 並びは JPCERT/CC のフィッシングURL一覧（2025-10〜2026-09）で件数の多いブランドを先に入れた。
// domains は確かなものだけ。公式の別ドメインが漏れていると「危険」と出るので、見つけたら足す。
//
// words: 区切り（- . _）の頭から、区切りを詰めて読んだときにこの綴りで始まるかを見る（eki-net → ekinet、smbccerd → smbc）。
//        0→o などの似せ方も戻して見る。語の途中に入っているだけ（infoamazonia の amazon）は見ない。
// tokens: - や . で区切った1語とぴったり一致するかを見る。ana や jcb のように短い名前。
// common: true は普通の言葉でもある名前（apple、visa など）。見つかっても「注意」どまり。

export type Brand = {
  name: string;
  domains: string[];
  words?: string[];
  tokens?: string[];
  // これを含むなら、この会社の名前とは見なさない（oricon は オリコ ではない）
  except?: string[];
  common?: boolean;
};

export const brands: Brand[] = [
  {
    name: "Amazon",
    words: ["amazon"],
    domains: [
      "amazon.co.jp", "amazon.jp", "amazon.com", "amazon.co.uk", "amazon.de", "amazon.fr", "amazon.it", "amazon.es",
      "amazon.ca", "amazon.com.au", "amazon.in", "amazon.com.br", "amazon.com.mx", "amazon.nl", "amazon.sg", "amazon.ae",
      "amazon.sa", "amazon.se", "amazon.pl", "amazon.com.tr", "amazon.eg", "amazon.com.be", "amazon.cn",
      "media-amazon.com", "ssl-images-amazon.com", "amazon-adsystem.com", "amazontrust.com", "amazonpay.in",
      "amazonvideo.com", "amazonalexa.com", "amazon.dev", "awsstatic.com", "aboutamazon.com", "aboutamazon.jp", "assoc-amazon.com", "assoc-amazon.jp",
    ],
  },
  { name: "PayPal", words: ["paypal"], domains: ["paypal.com", "paypal.me", "paypalobjects.com", "paypal-community.com"] },
  { name: "PayPay", words: ["paypay"], domains: ["paypay.ne.jp", "paypay-bank.co.jp", "paypay-card.co.jp", "paypay-sec.co.jp"] },
  {
    name: "Microsoft",
    words: ["microsoft", "office365", "onedrive", "outlook"],
    domains: [
      "microsoft.com", "microsoftonline.com", "live.com", "office.com", "office.net", "outlook.com", "outlook.jp",
      "onedrive.com", "sharepoint.com", "office365.com", "onmicrosoft.com", "microsoftpersonalcontent.com", "microsoft365.com", "msn.com", "windows.com", "azure.com", "msftauth.net", "cloud.microsoft",
    ],
  },
  {
    name: "Google",
    words: ["google", "gmail"],
    domains: [
      "google.com", "google.co.jp", "gmail.com", "googleapis.com", "googleusercontent.com", "googlevideo.com",
      "googlesyndication.com", "googletagmanager.com", "googletagservices.com", "googledomains.com", "googlezip.net", "doubleclick.net", "google-analytics.com", "googleadservices.com", "googleblog.com",
    ],
  },
  { name: "Apple", words: ["icloud", "appleid"], domains: ["apple.com", "icloud.com", "icloud-content.com", "apple-cloudkit.com", "cdn-apple.com"] },
  { name: "Apple", tokens: ["apple"], domains: ["apple.com", "icloud.com"], common: true },
  {
    name: "楽天",
    words: ["rakuten"],
    domains: [
      "rakuten.co.jp", "rakuten.com", "rakuten.jp", "rakuten-card.co.jp", "rakuten-bank.co.jp", "rakuten-sec.co.jp",
      "rakuten.ne.jp", "rakuten-static.com", "rakuten-life.co.jp", "rakuten.tv", "rakuten-viki.com",
    ],
  },
  { name: "三井住友", words: ["smbc"], domains: ["smbc.co.jp", "smbc-card.com", "smbcnikko.co.jp", "smbc-gp.co.jp", "smbc-fs.co.jp"] },
  { name: "三菱UFJ", words: ["mufg"], domains: ["mufg.jp", "bk.mufg.jp", "cr.mufg.jp"] },
  { name: "みずほ", words: ["mizuho"], domains: ["mizuhobank.co.jp", "mizuho-fg.co.jp", "mizuho-sc.com"] },
  { name: "りそな", words: ["resona", "risona"], except: ["resonan"], domains: ["resonabank.co.jp", "resona-gr.co.jp", "saitamaresona.co.jp"] },
  { name: "ゆうちょ", words: ["jpbank", "yuucho", "yucho"], domains: ["jp-bank.japanpost.jp", "japanpost.jp"] },
  { name: "日本郵便", words: ["japanpost", "jppost"], domains: ["japanpost.jp", "post.japanpost.jp"] },
  { name: "ヤマト運輸", words: ["kuronekoyamato", "kuroneko"], domains: ["kuronekoyamato.co.jp", "yamato-hd.co.jp"] },
  { name: "ヤマト運輸", tokens: ["yamato"], domains: ["kuronekoyamato.co.jp", "yamato-hd.co.jp"], common: true },
  { name: "佐川急便", words: ["sagawa"], domains: ["sagawa-exp.co.jp", "sg-hldgs.co.jp"] },
  { name: "えきねっと", words: ["ekinet", "jreast"], domains: ["eki-net.com", "jreast.co.jp", "jreast-app.jp"] },
  { name: "ANA", words: ["anamileage", "anaskyweb", "ananet"], tokens: ["ana"], domains: ["ana.co.jp", "anahd.co.jp", "ana-sky.com"] },
  { name: "JAL", words: ["jalmileage"], tokens: ["jal"], domains: ["jal.co.jp", "jal.com", "jal.net"] },
  { name: "JCB", words: ["jcbcard", "myjcb"], tokens: ["jcb"], domains: ["jcb.co.jp", "jcb.jp", "jcbcard.jp", "global.jcb", "jcb"] },
  { name: "VISA", tokens: ["visa"], domains: ["visa.co.jp", "visa.com"], common: true },
  { name: "VISA", words: ["visajapan"], domains: ["visa.co.jp", "visa.com"] },
  { name: "American Express", words: ["americanexpress"], tokens: ["amex"], domains: ["americanexpress.com", "aexp.com", "aexp-static.com"] },
  { name: "セゾンカード", words: ["saison"], domains: ["saisoncard.co.jp", "saison.co.jp", "credit-saison.co.jp"] },
  { name: "エポスカード", words: ["eposcard", "eposnet"], tokens: ["epos"], domains: ["eposcard.co.jp", "eposnet.jp"] },
  { name: "ビューカード", words: ["viewcard", "viewsnet"], domains: ["viewsnet.jp", "jreast.co.jp"] },
  { name: "オリコ", words: ["orico"], except: ["oricon"], domains: ["orico.co.jp", "orico.jp"] },
  { name: "UCカード", words: ["uccard"], domains: ["uccard.co.jp"] },
  { name: "dカード・ドコモ", words: ["docomo", "dcard"], domains: ["docomo.ne.jp", "nttdocomo.co.jp", "dcard.docomo.ne.jp", "smt.docomo.ne.jp"] },
  { name: "au・KDDI", tokens: ["kddi"], domains: ["kddi.com", "au.com", "auone.jp", "kddi.ne.jp"] },
  { name: "ソフトバンク", words: ["softbank"], except: ["softbankhawks"], domains: ["softbank.jp", "softbank.co.jp", "mb.softbank.jp", "softbank.ne.jp"] },
  { name: "NHK", tokens: ["nhk"], domains: ["nhk.or.jp", "nhk.jp"] },
  { name: "総務省", words: ["soumu"], domains: ["soumu.go.jp"] },
  { name: "警視庁", words: ["keishicho"], domains: ["keishicho.metro.tokyo.lg.jp", "metro.tokyo.lg.jp"] },
  { name: "メルカリ", words: ["mercari"], domains: ["mercari.com", "mercari.jp", "merpay.com"] },
  { name: "イープラス", words: ["eplus"], domains: ["eplus.jp", "eplus.co.jp"] },
  { name: "ペアーズ", tokens: ["pairs"], domains: ["pairs.lv", "pairs.am"], common: true },
  { name: "@nifty", words: ["nifty"], domains: ["nifty.com", "nifty.jp"] },
  { name: "BIGLOBE", words: ["biglobe"], domains: ["biglobe.ne.jp", "biglobe.co.jp"] },
  { name: "Netflix", words: ["netflix"], domains: ["netflix.com", "netflix.net", "nflxext.com", "nflxvideo.net", "nflximg.net", "nflxso.net"] },
  { name: "LINE", words: ["lineyahoo"], domains: ["line.me", "lin.ee", "line-apps.com", "lycorp.co.jp", "linecorp.com"] },
];

// ブランドではないが、よく知られていて間違いのないドメイン
export const otherKnownDomains = ["github.com", "yahoo.co.jp", "line.me", "lin.ee", "cloudflare.com", "wikipedia.org"];

// 誰でも作れるメールのドメイン
export const freeMailDomains = new Set([
  "gmail.com", "yahoo.co.jp", "ymail.ne.jp", "outlook.com", "outlook.jp", "hotmail.com", "hotmail.co.jp", "icloud.com", "me.com", "aol.com",
]);
