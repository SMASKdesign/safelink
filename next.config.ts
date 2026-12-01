import type { NextConfig } from "next";

// 広く検索に出すまでは noindex（SITE_INDEX=1 で外す）。リンクを知っていれば誰でも使える
const indexable = process.env.SITE_INDEX === "1";

const config: NextConfig = {
  poweredByHeader: false,
  outputFileTracingRoot: process.cwd(),
  // data/ の一覧はサーバーが実行時に読むので、書き出しに含める（ブラウザからは取り出せない）
  outputFileTracingIncludes: { "/": ["./data/**/*"], "/*": ["./data/**/*"] },
  async headers() {
    const base = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    ];
    if (!indexable) base.push({ key: "X-Robots-Tag", value: "noindex, nofollow" });
    return [{ source: "/:path*", headers: base }];
  },
};

export default config;
