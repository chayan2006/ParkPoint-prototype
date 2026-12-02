import { requireUser } from "@/lib/auth";
import { getRepo } from "@/lib/data";
import { handle, readJson } from "@/lib/http";
import { addVehicle, type VehicleInput } from "@/lib/services/parking";

export const GET = handle(async () => {
  const user = await requireUser();
  return { vehicles: await getRepo().listVehicles(user.id) };
});

export const POST = handle(async (req) => {
  const user = await requireUser();
  return { vehicle: await addVehicle(user, await readJson<VehicleInput>(req)) };
});
