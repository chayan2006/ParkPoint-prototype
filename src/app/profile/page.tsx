import type { Metadata } from "next";
import { ProfileClient } from "@/components/rider/profile-client";
import { requirePageUser, toPublicUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  const user = await requirePageUser("/profile");
  return (
    <div className="mx-auto max-w-md px-4 py-4">
      <ProfileClient user={toPublicUser(user)} />
    </div>
  );
}
