import type { NextConfig } from "next";

const config: NextConfig = {
  // data/ の一覧はサーバーが実行時に読むので、書き出しに含める
  outputFileTracingIncludes: { "/": ["./data/**/*"] },
};

export default config;
