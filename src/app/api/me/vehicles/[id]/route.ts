import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { handle, readJson } from "@/lib/http";
import { removeVehicle, updateVehicle, type VehicleInput } from "@/lib/services/parking";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = handle(async (req: NextRequest, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return { vehicle: await updateVehicle(user, id, await readJson<VehicleInput>(req)) };
});

export const DELETE = handle(async (_req: NextRequest, ctx: Ctx) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await removeVehicle(user, id);
  return { ok: true };
});
