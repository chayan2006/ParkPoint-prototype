"use client";

import { Bike, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { EmptyState, ErrorState } from "@/components/states";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError } from "@/lib/client/api";
import { formatPlate } from "@/lib/plate";
import type { Vehicle, VehicleType } from "@/lib/types";
import { cn } from "@/lib/utils";

const TYPES: VehicleType[] = ["scooter", "motorcycle", "e-bike"];

function VehicleForm({ initial, onSaved, onCancel }: { initial?: Vehicle; onSaved: () => void; onCancel: () => void }) {
  const [plate, setPlate] = useState(initial ? formatPlate(initial.plate_no) : "");
  const [nickname, setNickname] = useState(initial?.nickname ?? "");
  const [type, setType] = useState<VehicleType>(initial?.type ?? "scooter");
  const [color, setColor] = useState(initial?.color ?? "");
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const body = { plate_no: plate, nickname, type, color };
      if (initial) await api(`/api/me/vehicles/${initial.id}`, { method: "PATCH", body });
      else await api("/api/me/vehicles", { body });
      toast.success(initial ? "Vehicle updated" : "Vehicle added");
      onSaved();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Couldn't save.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="v-plate">Number plate</Label>
        <Input id="v-plate" value={plate} onChange={(e) => setPlate(e.target.value)} placeholder="PB08 AB 1234" autoCapitalize="characters" required />
      </div>
      <div className="space-y-2">
        <Label>Type</Label>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Vehicle type">
          {TYPES.map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={type === t}
              onClick={() => setType(t)}
              className={cn("min-h-12 rounded-xl border text-sm font-semibold capitalize", type === t ? "border-primary bg-primary/10 text-primary" : "hover:border-foreground/40")}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor="v-nick">Nickname</Label>
          <Input id="v-nick" value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="Optional" maxLength={40} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="v-color">Colour</Label>
          <Input id="v-color" value={color} onChange={(e) => setColor(e.target.value)} placeholder="Optional" maxLength={30} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy && <Loader2 className="animate-spin" />} Save
        </Button>
      </div>
    </form>
  );
}

export function VehiclesClient({ first, next }: { first?: boolean; next?: string }) {
  const { data, error, isLoading, mutate } = useSWR<{ vehicles: Vehicle[] }>("/api/me/vehicles");
  const [editing, setEditing] = useState<Vehicle | "new" | null>(null);

  async function remove(v: Vehicle) {
    try {
      await api(`/api/me/vehicles/${v.id}`, { method: "DELETE" });
      toast.success("Vehicle removed");
      void mutate();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Couldn't remove.");
    }
  }

  return (
    <div className="space-y-4">
      {first && (
        <div className="rounded-2xl border-2 border-primary bg-primary/5 p-4">
          <p className="text-lg font-bold">Welcome! Add your bike to start.</p>
          <p className="text-sm text-muted-foreground">You only do this once. Then every check-in is one tap.</p>
        </div>
      )}
      {isLoading ? (
        <Skeleton className="h-20 w-full rounded-xl" />
      ) : error ? (
        <ErrorState onRetry={() => mutate()} />
      ) : !data?.vehicles.length ? (
        <EmptyState icon={Bike} title="No vehicles yet">
          Add the scooter, motorcycle or e-bike you ride to campus.
        </EmptyState>
      ) : (
        <ul className="space-y-2">
          {data.vehicles.map((v) => (
            <li key={v.id}>
              <Card className="flex-row items-center gap-3 px-4 py-3">
                <span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary">
                  <Bike className="size-6" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{v.nickname || formatPlate(v.plate_no)}</p>
                  <p className="text-sm text-muted-foreground">
                    <span className="font-mono">{formatPlate(v.plate_no)}</span> · <span className="capitalize">{v.type}</span>
                    {v.color && ` · ${v.color}`}
                  </p>
                </div>
                <Button variant="ghost" size="icon" aria-label={`Edit ${formatPlate(v.plate_no)}`} onClick={() => setEditing(v)}>
                  <Pencil />
                </Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="ghost" size="icon" aria-label={`Remove ${formatPlate(v.plate_no)}`}>
                      <Trash2 />
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Remove {formatPlate(v.plate_no)}?</AlertDialogTitle>
                      <AlertDialogDescription>Its parking history is deleted too.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Keep</AlertDialogCancel>
                      <AlertDialogAction variant="destructive" onClick={() => remove(v)}>
                        Remove
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </Card>
            </li>
          ))}
        </ul>
      )}
      <Button size="lg" variant={data?.vehicles.length ? "outline" : "default"} className="w-full" onClick={() => setEditing("new")}>
        <Plus /> Add vehicle
      </Button>
      {first && !!data?.vehicles.length && (
        <Button asChild size="lg" className="w-full">
          <Link href={next ?? "/"}>Continue</Link>
        </Button>
      )}

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing === "new" ? "Add vehicle" : "Edit vehicle"}</DialogTitle>
          </DialogHeader>
          {editing && (
            <VehicleForm
              initial={editing === "new" ? undefined : editing}
              onCancel={() => setEditing(null)}
              onSaved={() => {
                setEditing(null);
                void mutate();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
