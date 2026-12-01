// ドメインの登録日を調べる（サーバー側だけ）。どちらも無料で鍵は要らない。
//   .jp: JPRS の WHOIS（whois.jprs.jp の 43番）
//   それ以外: IANA の一覧から各登録機関の RDAP を引く
// 問い合わせ先は決まった登録機関だけで、利用者の入れた URL そのものには一切つながない。

import { connect } from "node:net";

const TIMEOUT = 5000;
const TTL = 12 * 60 * 60 * 1000;
const MAX_CACHE = 1000;

type Entry = { value: string | null; at: number };
const cache = new Map<string, Entry>();
let bootstrap: { at: number; map: Map<string, string> } | null = null;

const domainShape = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/;

function remember(domain: string, value: string | null) {
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value!);
  cache.set(domain, { value, at: Date.now() });
  return value;
}

function whois(server: string, query: string) {
  return new Promise<string>((resolve) => {
    let text = "";
    const socket = connect(43, server);
    const done = () => {
      socket.destroy();
      resolve(text);
    };
    socket.setTimeout(TIMEOUT, done);
    socket.on("connect", () => socket.write(`${query}\r\n`));
    socket.on("data", (chunk) => (text += chunk.toString("utf8")));
    socket.on("end", done);
    socket.on("error", done);
  });
}

async function fromJprs(domain: string) {
  const text = await whois("whois.jprs.jp", `${domain}/e`);
  const m = text.match(/\[(?:Created on|Registered Date)\]\s+(\d{4})\/(\d{2})\/(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

async function rdapBases() {
  if (bootstrap && Date.now() - bootstrap.at < TTL) return bootstrap.map;
  const res = await fetch("https://data.iana.org/rdap/dns.json", { signal: AbortSignal.timeout(TIMEOUT) });
  const json = (await res.json()) as { services: [string[], string[]][] };
  const map = new Map<string, string>();
  for (const [tlds, urls] of json.services) {
    const url = urls.find((u) => u.startsWith("https://")) ?? urls[0];
    for (const tld of tlds) map.set(tld.toLowerCase(), url.replace(/\/?$/, "/"));
  }
  bootstrap = { at: Date.now(), map };
  return map;
}

async function fromRdap(domain: string) {
  const base = (await rdapBases()).get(domain.split(".").at(-1)!);
  if (!base) return null;
  const res = await fetch(`${base}domain/${domain}`, {
    headers: { accept: "application/rdap+json" },
    redirect: "follow",
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { events?: { eventAction: string; eventDate: string }[] };
  const event = json.events?.find((e) => e.eventAction === "registration");
  return event ? event.eventDate.slice(0, 10) : null;
}

// 返り値: "2026-11-02" のような日付。分からなければ null
export async function registeredOn(domain: string): Promise<string | null> {
  const name = domain.toLowerCase();
  if (!domainShape.test(name)) return null;
  const hit = cache.get(name);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  try {
    return remember(name, name.endsWith(".jp") ? await fromJprs(name) : await fromRdap(name));
  } catch {
    return remember(name, null);
  }
}
