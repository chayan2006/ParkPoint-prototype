import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { notFound } from "@/lib/errors";
import { handle, readJson } from "@/lib/http";
import { createBlock, createLot, createZone } from "@/lib/services/admin";

type Ctx = { params: Promise<{ kind: string }> };
const creators = { lots: createLot, zones: createZone, blocks: createBlock };

/** POST /api/admin/lots | zones | blocks */
export const POST = handle(async (req: NextRequest, ctx: Ctx) => {
  await requireUser(["admin"]);
  const { kind } = await ctx.params;
  const create = creators[kind as keyof typeof creators];
  if (!create) throw notFound("Resource");
  return { item: await create(await readJson<Record<string, unknown>>(req)) };
});
