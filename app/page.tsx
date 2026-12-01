import { lists } from "@/lib/server/data.ts";
import Checker from "./Checker.tsx";

export const dynamic = "force-dynamic";

export default async function Page() {
  const { through } = await lists();
  return <Checker through={through} />;
}
