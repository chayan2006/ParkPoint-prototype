"use client";

import { Loader2, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { ErrorState } from "@/components/states";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, ApiError } from "@/lib/client/api";
import type { Block, Lot, Walk, Zone } from "@/lib/types";

interface Campus {
  lots: Lot[];
  zones: Zone[];
  blocks: Block[];
  walks: Walk[];
}

type Kind = "lots" | "zones" | "blocks";
type Field = { key: string; label: string; type: "text" | "number" | "switch" | "select"; options?: { value: string; label: string }[]; hint?: string };

const FIELDS: Record<Kind, Field[]> = {
  lots: [
    { key: "code", label: "Code", type: "text", hint: "Short, e.g. MAIN" },
    { key: "name", label: "Name", type: "text" },
    { key: "description", label: "Description", type: "text", hint: "e.g. In front of Block 28" },
    { key: "lat", label: "Latitude", type: "number" },
    { key: "lng", label: "Longitude", type: "number" },
  ],
  zones: [
    { key: "lot_id", label: "Lot", type: "select" },
    { key: "code", label: "Code", type: "text", hint: "Printed on the QR, e.g. MAIN-D. Changing it voids the printed QR." },
    { key: "name", label: "Name", type: "text", hint: "e.g. Zone D" },
    { key: "capacity", label: "Capacity (spots)", type: "number" },
    { key: "lat", label: "Latitude", type: "number" },
    { key: "lng", label: "Longitude", type: "number" },
    { key: "is_official", label: "Official zone", type: "switch", hint: "Off = temporary or overflow area." },
  ],
  blocks: [
    { key: "name", label: "Name", type: "text", hint: "e.g. Block 34" },
    { key: "lat", label: "Latitude", type: "number" },
    { key: "lng", label: "Longitude", type: "number" },
  ],
};

const SINGULAR: Record<Kind, string> = { lots: "lot", zones: "zone", blocks: "block" };

function EntityDialog({
  kind, initial, lots, onClose, onSaved,
}: { kind: Kind; initial: Record<string, unknown> & { id?: string }; lots: Lot[]; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<Record<string, unknown>>(initial);
  const [busy, setBusy] = useState(false);
  const editing = !!initial.id;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const body = Object.fromEntries(FIELDS[kind].map((f) => [f.key, f.type === "number" ? Number(form[f.key]) : form[f.key]]));
      if (editing) await api(`/api/admin/${kind}/${initial.id}`, { method: "PATCH", body });
      else await api(`/api/admin/${kind}`, { body });
      toast.success(`${SINGULAR[kind][0].toUpperCase()}${SINGULAR[kind].slice(1)} saved`);
      onSaved();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Couldn't save.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? `Edit ${SINGULAR[kind]}` : `Add ${SINGULAR[kind]}`}</DialogTitle>
          <DialogDescription>Coordinates and capacities are placeholders until measured on campus.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-3">
          {FIELDS[kind].map((f) => (
            <div key={f.key} className="space-y-1.5">
              {f.type === "switch" ? (
                <div className="flex items-center justify-between gap-3 rounded-xl border p-3">
                  <Label htmlFor={f.key}>{f.label}</Label>
                  <Switch id={f.key} checked={!!form[f.key]} onCheckedChange={(v) => setForm({ ...form, [f.key]: v })} />
                </div>
              ) : f.type === "select" ? (
                <>
                  <Label>{f.label}</Label>
                  <Select value={String(form[f.key] ?? "")} onValueChange={(v) => setForm({ ...form, [f.key]: v })}>
                    <SelectTrigger className="w-full" aria-label={f.label}>
                      <SelectValue placeholder="Pick a lot" />
                    </SelectTrigger>
                    <SelectContent>
                      {lots.map((l) => (
                        <SelectItem key={l.id} value={l.id}>
                          {l.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </>
              ) : (
                <>
                  <Label htmlFor={f.key}>{f.label}</Label>
                  <Input
                    id={f.key}
                    type={f.type === "number" ? "number" : "text"}
                    step={f.key === "lat" || f.key === "lng" ? "0.00001" : "1"}
                    inputMode={f.type === "number" ? "decimal" : undefined}
                    value={String(form[f.key] ?? "")}
                    onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                    required={f.key !== "description"}
                  />
                </>
              )}
              {f.hint && <p className="text-xs text-muted-foreground">{f.hint}</p>}
            </div>
          ))}
          <div className="grid grid-cols-2 gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />} Save
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteButton({ kind, id, label, onDone }: { kind: Kind; id: string; label: string; onDone: () => void }) {
  async function remove() {
    try {
      await api(`/api/admin/${kind}/${id}`, { method: "DELETE" });
      toast.success(`${label} deleted`);
      onDone();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Couldn't delete.");
    }
  }
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Delete ${label}`}>
          <Trash2 />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {label}?</AlertDialogTitle>
          <AlertDialogDescription>
            {kind === "lots" ? "Its zones, walk times and history are deleted too." : kind === "zones" ? "Its parking history is deleted too, and its QR stops working." : "Its walk times are deleted too."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={remove}>
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function WalkMatrix({ campus, onSaved }: { campus: Campus; onSaved: () => void }) {
  const initial = useMemo(() => {
    const m: Record<string, string> = {};
    for (const w of campus.walks) m[`${w.lot_id}|${w.block_id}`] = String(w.walk_minutes);
    return m;
  }, [campus.walks]);
  const [cells, setCells] = useState<Record<string, string>>(initial);
  const [busy, setBusy] = useState(false);
  const changed = Object.keys({ ...initial, ...cells }).filter((k) => (initial[k] ?? "") !== (cells[k] ?? ""));
  const num = (n: string) => Number(n.match(/\d+/)?.[0] ?? 9999);
  const blocks = [...campus.blocks].sort((a, b) => num(a.name) - num(b.name));

  async function save() {
    setBusy(true);
    try {
      const items = changed.map((k) => {
        const [lot_id, block_id] = k.split("|");
        const v = cells[k] ?? "";
        return { lot_id, block_id, walk_minutes: v === "" ? null : Number(v) };
      });
      await api("/api/admin/walks", { method: "PUT", body: { items } });
      toast.success(`Saved ${items.length} walk time${items.length === 1 ? "" : "s"}`);
      onSaved();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Couldn't save walk times.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Walking minutes from each lot to each block. Used by &quot;Where should I park?&quot;. Leave a cell empty if unknown.</p>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="sticky left-0 bg-card">Block</TableHead>
              {campus.lots.map((l) => (
                <TableHead key={l.id} className="text-center">
                  {l.name.replace(" Parking", "")}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {blocks.map((b) => (
              <TableRow key={b.id}>
                <TableCell className="sticky left-0 bg-card font-semibold">{b.name}</TableCell>
                {campus.lots.map((l) => {
                  const k = `${l.id}|${b.id}`;
                  return (
                    <TableCell key={k} className="p-1.5 text-center">
                      <Input
                        aria-label={`Minutes from ${l.name} to ${b.name}`}
                        inputMode="numeric"
                        value={cells[k] ?? ""}
                        onChange={(e) => setCells({ ...cells, [k]: e.target.value.replace(/\D/g, "").slice(0, 3) })}
                        className="mx-auto h-10 w-16 text-center"
                      />
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Button onClick={save} disabled={busy || changed.length === 0}>
        {busy ? <Loader2 className="animate-spin" /> : <Save />} Save {changed.length ? `${changed.length} change${changed.length === 1 ? "" : "s"}` : "walk times"}
      </Button>
    </div>
  );
}

export function LotsAdmin() {
  const { data, error, isLoading, mutate } = useSWR<Campus>("/api/admin/campus");
  const [dialog, setDialog] = useState<{ kind: Kind; initial: Record<string, unknown> & { id?: string } } | null>(null);
  const [walkKey, setWalkKey] = useState(0);

  if (error) return <ErrorState onRetry={() => mutate()} />;
  if (isLoading || !data) return <Skeleton className="h-96 w-full rounded-xl" />;
  const refresh = () => {
    setDialog(null);
    void mutate();
  };

  return (
    <>
      <Tabs defaultValue="lots">
        <TabsList>
          <TabsTrigger value="lots">Lots &amp; zones</TabsTrigger>
          <TabsTrigger value="blocks">Blocks</TabsTrigger>
          <TabsTrigger value="walks">Walk times</TabsTrigger>
        </TabsList>

        <TabsContent value="lots" className="space-y-4 pt-3">
          {data.lots.map((lot) => {
            const zones = data.zones.filter((z) => z.lot_id === lot.id).sort((a, b) => a.code.localeCompare(b.code));
            return (
              <Card key={lot.id} className="gap-3 px-4 py-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-bold">
                      {lot.name} <span className="font-mono text-xs font-normal text-muted-foreground">{lot.code}</span>
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      {lot.description} · {lot.lat.toFixed(5)}, {lot.lng.toFixed(5)} · {zones.reduce((s, z) => s + z.capacity, 0)} spots
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon-sm" aria-label={`Edit ${lot.name}`} onClick={() => setDialog({ kind: "lots", initial: { ...lot } })}>
                      <Pencil />
                    </Button>
                    <DeleteButton kind="lots" id={lot.id} label={lot.name} onDone={refresh} />
                  </div>
                </div>
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Code</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead className="text-right">Capacity</TableHead>
                        <TableHead className="hidden sm:table-cell">Position</TableHead>
                        <TableHead>Official</TableHead>
                        <TableHead className="w-24" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {zones.map((z) => (
                        <TableRow key={z.id}>
                          <TableCell className="font-mono text-xs">{z.code}</TableCell>
                          <TableCell className="font-semibold">{z.name}</TableCell>
                          <TableCell className="text-right tabular-nums">{z.capacity}</TableCell>
                          <TableCell className="hidden font-mono text-xs text-muted-foreground sm:table-cell">
                            {z.lat.toFixed(5)}, {z.lng.toFixed(5)}
                          </TableCell>
                          <TableCell>{z.is_official ? "Yes" : "Temporary"}</TableCell>
                          <TableCell className="text-right">
                            <Button variant="ghost" size="icon-sm" aria-label={`Edit ${z.code}`} onClick={() => setDialog({ kind: "zones", initial: { ...z } })}>
                              <Pencil />
                            </Button>
                            <DeleteButton kind="zones" id={z.id} label={z.code} onDone={refresh} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="self-start"
                  onClick={() =>
                    setDialog({ kind: "zones", initial: { lot_id: lot.id, code: `${lot.code}-`, name: "Zone ", capacity: 30, lat: lot.lat, lng: lot.lng, is_official: true } })
                  }
                >
                  <Plus /> Add zone
                </Button>
              </Card>
            );
          })}
          <Button onClick={() => setDialog({ kind: "lots", initial: { code: "", name: "", description: "", lat: 31.2536, lng: 75.7037 } })}>
            <Plus /> Add lot
          </Button>
        </TabsContent>

        <TabsContent value="blocks" className="space-y-3 pt-3">
          <div className="overflow-x-auto rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Block</TableHead>
                  <TableHead>Position</TableHead>
                  <TableHead className="w-24" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...data.blocks]
                  .sort((a, b) => Number(a.name.match(/\d+/)?.[0] ?? 0) - Number(b.name.match(/\d+/)?.[0] ?? 0))
                  .map((b) => (
                    <TableRow key={b.id}>
                      <TableCell className="font-semibold">{b.name}</TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {b.lat.toFixed(5)}, {b.lng.toFixed(5)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="icon-sm" aria-label={`Edit ${b.name}`} onClick={() => setDialog({ kind: "blocks", initial: { ...b } })}>
                          <Pencil />
                        </Button>
                        <DeleteButton kind="blocks" id={b.id} label={b.name} onDone={refresh} />
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </div>
          <Button onClick={() => setDialog({ kind: "blocks", initial: { name: "Block ", lat: 31.2536, lng: 75.7037 } })}>
            <Plus /> Add block
          </Button>
        </TabsContent>

        <TabsContent value="walks" className="pt-3">
          <WalkMatrix
            key={walkKey}
            campus={data}
            onSaved={() => {
              void mutate().then(() => setWalkKey((k) => k + 1));
            }}
          />
        </TabsContent>
      </Tabs>

      {dialog && <EntityDialog kind={dialog.kind} initial={dialog.initial} lots={data.lots} onClose={() => setDialog(null)} onSaved={refresh} />}
    </>
  );
}
