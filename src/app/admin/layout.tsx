import type { ReactNode } from "react";
import { AdminNav } from "@/components/admin/admin-nav";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-4">
      <div className="space-y-3">
        <h1 className="text-2xl font-black tracking-tight">Admin</h1>
        <AdminNav />
      </div>
      {children}
    </div>
  );
}
