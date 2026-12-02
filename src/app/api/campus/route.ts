import { getRepo } from "@/lib/data";
import { handle } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Public: blocks and walking times (for "Where should I park?"). */
export const GET = handle(async () => {
  const repo = getRepo();
  const [lots, blocks, walks] = await Promise.all([repo.listLots(), repo.listBlocks(), repo.listWalks()]);
  const num = (n: string) => Number(n.match(/\d+/)?.[0] ?? 9999);
  return { lots, blocks: blocks.sort((a, b) => num(a.name) - num(b.name) || a.name.localeCompare(b.name)), walks };
});
