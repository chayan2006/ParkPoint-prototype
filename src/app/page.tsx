import { HomeClient } from "@/components/home/home-client";
import { getCurrentProfile, toPublicUser } from "@/lib/auth";

export default async function HomePage({ searchParams }: { searchParams: Promise<{ denied?: string; deleted?: string }> }) {
  const [{ denied, deleted }, profile] = await Promise.all([searchParams, getCurrentProfile()]);
  return <HomeClient user={profile ? toPublicUser(profile) : null} denied={denied === "1"} deleted={deleted === "1"} />;
}
