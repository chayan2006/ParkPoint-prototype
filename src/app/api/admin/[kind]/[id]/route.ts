import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { notFound } from "@/lib/errors";
import { handle, readJson } from "@/lib/http";
import { deleteThing, updateBlock, updateLot, updateZone } from "@/lib/services/admin";

type Ctx = { params: Promise<{ kind: string; id: string }> };
const updaters = { lots: updateLot, zones: updateZone, blocks: updateBlock };

export const PATCH = handle(async (req: NextRequest, ctx: Ctx) => {
  await requireUser(["admin"]);
  const { kind, id } = await ctx.params;
  const update = updaters[kind as keyof typeof updaters];
  if (!update) throw notFound("Resource");
  return { item: await update(id, await readJson<Record<string, unknown>>(req)) };
});

export const DELETE = handle(async (_req: NextRequest, ctx: Ctx) => {
  await requireUser(["admin"]);
  const { kind, id } = await ctx.params;
  if (kind !== "lots" && kind !== "zones" && kind !== "blocks") throw notFound("Resource");
  await deleteThing(kind, id);
  return { ok: true };
});
