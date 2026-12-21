import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useParams, Link } from "wouter";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  ArrowLeft, Plus, Trash2, Clock, Package, Wrench,
  Receipt, BarChart3, RefreshCw, TrendingUp, TrendingDown,
  Minus, AlertTriangle, CheckCircle2, FileDown, Check, X, Pencil, Coins} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useConfirm } from "@/hooks/use-confirm";
import { downloadPdf } from "@/lib/pdf";
import { berechneVorkalkulationsAngebotspreis } from "@shared/schema";

const openPdfInTab = (url: string, filename = "dokument.pdf") => { downloadPdf(url, filename); }; // kept for compat

const API_BASE = "__PORT_5000__".startsWith("__") ? "" : "__PORT_5000__";

async function downloadKalkulationPdf(auftragId: string, typ: "vorkalkulation" | "nachkalkulation", toast: (t: any) => void) {
  const r = await fetch(`${API_BASE}/api/auftraege/${auftragId}/kalkulation-pdf?typ=${typ}`, { method: "POST" });
  if (!r.ok) { const err = await r.json().catch(() => ({ message: "PDF Fehler" })); toast({ title: "PDF Fehler", description: err.message, variant: "destructive" }); return; }
  const blob = await r.blob();
  const url = URL.createObjectURL(blob);
  openPdfInTab(url, "Nachkalkulation.pdf");
  toast({ title: "PDF heruntergeladen ✓", description: "Wird im Browser geöffnet" });
}
const chf = (v: number) => `CHF ${v.toFixed(2)}`;
const num = (v: any) => parseFloat(v) || 0;

const BEREICHE = ["Planung/AVOR", "Werkstatt", "Montage"];
const UNTERKATEGORIEN: Record<string, string[]> = {
  "Planung/AVOR": ["Ausmass", "Vorbereitung", "Planung", "Begleitung", "Abrechnung"],
  "Werkstatt": ["Vorbereitung", "Zuschnitt", "Fertigung"],
  "Montage": ["Vorbereitung", "Reisen", "Baustelle einrichten", "Rohmontage", "Gläser einsetzen", "Beschläge einstellen", "Übergabe"],
};
const EINHEITEN = ["Stk", "m", "m²", "kg", "L", "Psch", "h", "km"];
const SOEK_KATEGORIEN = ["Distanz km", "Verpflegung", "Unterkunft", "PW km", "Firmenbus km", "LKW km", "Parkgebühren", "Werkzeug-Sonderkauf", "Sonstiges"];

interface NkStunde { id?: string; auftrag_id: string; bereich: string; unterkategorie?: string; mitarbeiter_name: string; datum: string; ist_stunden: number; stundensatz: number; total_chf: number; quelle: string; zeiterfassung_id?: string; bemerkung?: string; }
interface NkMaterial { id?: string; auftrag_id: string; bezeichnung: string; kategorie: string; lieferant: string; betrag_chf: number; datum: string; rechnung_nr: string; bemerkung: string; }
interface NkFremd { id?: string; auftrag_id: string; bezeichnung: string; lieferant: string; betrag_chf: number; datum: string; rechnung_nr: string; bemerkung: string; }
interface NkSoek { id?: string; auftrag_id: string; bezeichnung: string; anzahl: number; einheit: string; preis_pro_einheit: number; total_chf: number; datum: string; bemerkung: string; }
interface VkStunde { id?: string; ort: string; bereich?: string; soll_stunden: number; stundensatz: number; }
interface VkConfig { risiko_gewinn_prozent: number; rabatt_prozent: number; skonto_prozent: number; mwst_prozent: number; }

// ─── IST-Stunden Block ────────────────────────────────────────────────────────
function NkStundenBlock({ auftragId }: { auftragId: string }) {
  const { toast } = useToast();
  const { confirm: confirmDel, ConfirmDialog: ConfirmDlg_NkStunden } = useConfirm();
  const today = new Date().toISOString().split("T")[0];
  const emptyRow = { bereich: "Montage", unterkategorie: "Baustelle einrichten", mitarbeiter_name: "", datum: today, ist_stunden: "", stundensatz: "", bemerkung: "" };
  const [newRow, setNewRow] = useState(emptyRow);
  const [editId, setEditId] = useState<string | null>(null);
  const [editRow, setEditRow] = useState<any>({});

  const { data: saetze = [] } = useQuery<any[]>({ queryKey: ["/api/stundensaetze"], queryFn: async () => { const r = await apiRequest("GET", "/api/stundensaetze"); return r.json(); } });
  const { data: mitarbeiter = [] } = useQuery<any[]>({ queryKey: ["/api/mitarbeiter"], queryFn: async () => { const r = await apiRequest("GET", "/api/mitarbeiter"); return r.json(); } });

  // LIVE: kombiniert Zeiterfassung + manuelle Einträge aus Backend
  const { data: rows = [], isLoading } = useQuery<NkStunde[]>({
    queryKey: ["/api/nk-stunden", auftragId],
    queryFn: async () => { const r = await apiRequest("GET", `/api/kalkulation/${auftragId}/nk-stunden`); return r.json(); },
    refetchInterval: 30000, // Alle 30s automatisch neu laden
  });

  const addMutation = useMutation({
    mutationFn: async () => {
      const stunden = num(newRow.ist_stunden), satz = num(newRow.stundensatz);
      return apiRequest("POST", `/api/kalkulation/${auftragId}/nk-stunden`, {
        ...newRow, ist_stunden: stunden, stundensatz: satz, total_chf: stunden * satz,
      });
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/nk-stunden", auftragId] }); queryClient.invalidateQueries({ queryKey: ["/api/nk-stunden-manuell", auftragId] }); setNewRow(emptyRow); toast({ title: "IST-Stunden manuell erfasst ✓" }); },
  });

  // DELETE — löscht Zeiterfassung-Einträge aus zeiteintraege, manuelle aus nachkalkulation_stunden
  const deleteMutation = useMutation({
    mutationFn: async (row: NkStunde) => {
      if (row.quelle === "zeiterfassung" && row.zeiterfassung_id) {
        // Zeiterfassung-Eintrag löschen (auch aus zeiteintraege)
        return apiRequest("DELETE", `/api/kalkulation/nk-zeiterfassung/${row.zeiterfassung_id}`);
      }
      return apiRequest("DELETE", `/api/kalkulation/nk-stunden/${row.id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/nk-stunden", auftragId] }); queryClient.invalidateQueries({ queryKey: ["/api/nk-stunden-manuell", auftragId] });
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege"] });
      toast({ title: "Eintrag gelöscht ✓" });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (id: string) => {
      const stunden = num(editRow.ist_stunden), satz = num(editRow.stundensatz);
      return apiRequest("PUT", `/api/kalkulation/nk-stunden/${id}`, {
        bereich: editRow.bereich, unterkategorie: editRow.unterkategorie,
        mitarbeiter_name: editRow.mitarbeiter_name, datum: editRow.datum,
        ist_stunden: stunden, stundensatz: satz, total_chf: stunden * satz,
        bemerkung: editRow.bemerkung,
      });
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/nk-stunden", auftragId] }); queryClient.invalidateQueries({ queryKey: ["/api/nk-stunden-manuell", auftragId] }); setEditId(null); setEditRow({}); toast({ title: "Zeile aktualisiert" }); },
    onError: (e: any) => toast({ title: "Fehler", description: e.message, variant: "destructive" }),
  });

  const totalIst = rows.reduce((s, r) => s + num(r.ist_stunden), 0);
  const totalChf = rows.reduce((s, r) => s + num(r.total_chf), 0);
  const zeiterfassungRows = rows.filter(r => r.quelle === "zeiterfassung");
  const manuelleRows = rows.filter(r => r.quelle !== "zeiterfassung");

  const bereichColor: Record<string, string> = { "Planung/AVOR": "#1a3a6b", "Werkstatt": "#6b4c2a", "Montage": "#e8620a" };

  return (
    <div className="space-y-4">
      {/* Live-Info */}
      <div className="flex items-center gap-3 p-3 bg-green-50 rounded-lg border border-green-200">
        <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse shrink-0" />
        <div className="flex-1">
          <p className="text-sm font-medium text-green-800">Live-Synchronisation aktiv</p>
          <p className="text-xs text-green-600">
            {zeiterfassungRows.length} aus Zeiterfassung (live) · {manuelleRows.length} manuell erfasst
          </p>
        </div>
        <Button size="sm" variant="ghost" className="text-xs text-green-700"
          onClick={() => queryClient.invalidateQueries({ queryKey: ["/api/nk-stunden", auftragId] })}>
          <RefreshCw className="h-3 w-3 mr-1" />Aktualisieren
        </Button>
      </div>

      {/* Tabelle */}
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="bg-muted/30">
              <th className="text-left px-2 py-1.5 text-xs font-medium">Bereich</th>
              <th className="text-left px-2 py-1.5 text-xs font-medium">Beschreibung</th>
              <th className="text-left px-2 py-1.5 text-xs font-medium">Mitarbeiter</th>
              <th className="text-left px-2 py-1.5 text-xs font-medium">Datum</th>
              <th className="text-right px-2 py-1.5 text-xs font-medium">IST Std.</th>
              <th className="text-right px-2 py-1.5 text-xs font-medium">Fr./h</th>
              <th className="text-right px-2 py-1.5 text-xs font-medium">Total CHF</th>
              <th className="text-left px-2 py-1.5 text-xs font-medium">Quelle</th>
              <th className="px-2 py-1.5"></th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={9} className="text-center py-4 text-muted-foreground text-xs">Laden...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={9} className="text-center py-6 text-muted-foreground text-xs">
                Noch keine IST-Stunden. Zeiterfassung im Auftrag erfassen oder manuell hinzufügen.
              </td></tr>
            ) : rows.map((r, i) => {
              const isEditing = editId === r.id && r.quelle !== "zeiterfassung";
              return isEditing ? (
                <tr key={r.id || `${r.zeiterfassung_id}-${i}`} className="bg-blue-50 dark:bg-blue-950/30">
                  <td className="px-1 py-1">
                    <Select value={editRow.bereich ?? "Montage"} onValueChange={v => setEditRow((p: any) => ({ ...p, bereich: v }))}>
                      <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>{BEREICHE.map(b => <SelectItem key={b} value={b}>{b}</SelectItem>)}</SelectContent>
                    </Select>
                  </td>
                  <td className="px-1 py-1"><Input className="h-7 text-xs" value={editRow.bemerkung ?? ""} onChange={e => setEditRow((p: any) => ({ ...p, bemerkung: e.target.value }))} /></td>
                  <td className="px-1 py-1"><Input className="h-7 text-xs" value={editRow.mitarbeiter_name ?? ""} onChange={e => setEditRow((p: any) => ({ ...p, mitarbeiter_name: e.target.value }))} /></td>
                  <td className="px-1 py-1"><Input type="date" className="h-7 text-xs" value={editRow.datum ?? ""} onChange={e => setEditRow((p: any) => ({ ...p, datum: e.target.value }))} /></td>
                  <td className="px-1 py-1"><Input type="number" step="0.25" className="h-7 text-xs text-right" value={editRow.ist_stunden ?? ""} onChange={e => setEditRow((p: any) => ({ ...p, ist_stunden: e.target.value }))} /></td>
                  <td className="px-1 py-1"><Input type="number" step="0.50" className="h-7 text-xs text-right" value={editRow.stundensatz ?? ""} onChange={e => setEditRow((p: any) => ({ ...p, stundensatz: e.target.value }))} /></td>
                  <td className="px-2 py-1 text-xs text-right font-mono font-semibold">{chf(num(editRow.ist_stunden) * num(editRow.stundensatz))}</td>
                  <td className="px-2 py-1"><Badge variant="secondary" className="text-xs">✏ Manuell</Badge></td>
                  <td className="px-1 py-1">
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" className="h-6 w-6 text-green-600" onClick={() => r.id && updateMutation.mutate(r.id)}><Check className="h-3 w-3" /></Button>
                      <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => { setEditId(null); setEditRow({}); }}><X className="h-3 w-3" /></Button>
                    </div>
                  </td>
                </tr>
              ) : (
                <tr key={r.id || `${r.zeiterfassung_id}-${i}`} className={i % 2 === 0 ? "bg-muted/10" : ""}
                  onDoubleClick={() => { if (r.quelle !== "zeiterfassung" && r.id) { setEditId(r.id); setEditRow({ bereich: r.bereich, unterkategorie: r.unterkategorie, mitarbeiter_name: r.mitarbeiter_name, datum: r.datum, ist_stunden: r.ist_stunden, stundensatz: r.stundensatz, bemerkung: r.bemerkung }); } }}>
                  <td className="px-2 py-1">
                    <span className="text-xs font-medium px-1.5 py-0.5 rounded" style={{ backgroundColor: (bereichColor[r.bereich] || "#888") + "20", color: bereichColor[r.bereich] || "#888" }}>{r.bereich}</span>
                  </td>
                  <td className="px-2 py-1 text-xs text-muted-foreground">{r.bemerkung || r.unterkategorie || "—"}</td>
                  <td className="px-2 py-1 text-xs">{r.mitarbeiter_name || "—"}</td>
                  <td className="px-2 py-1 text-xs font-mono">{r.datum}</td>
                  <td className="px-2 py-1 text-xs text-right font-mono">{num(r.ist_stunden).toFixed(2)}</td>
                  <td className="px-2 py-1 text-xs text-right font-mono text-muted-foreground">{num(r.stundensatz).toFixed(2)}</td>
                  <td className="px-2 py-1 text-xs text-right font-mono font-semibold">{chf(r.total_chf)}</td>
                  <td className="px-2 py-1">
                    <Badge variant={r.quelle === "zeiterfassung" ? "default" : "secondary"} className="text-xs">
                      {r.quelle === "zeiterfassung" ? "⏱ Zeiterfassung" : "✏ Manuell"}
                    </Badge>
                  </td>
                  <td className="px-1 py-1">
                    <div className="flex gap-1">
                      {r.quelle !== "zeiterfassung" && r.id && (
                        <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => { setEditId(r.id!); setEditRow({ bereich: r.bereich, unterkategorie: r.unterkategorie, mitarbeiter_name: r.mitarbeiter_name, datum: r.datum, ist_stunden: r.ist_stunden, stundensatz: r.stundensatz, bemerkung: r.bemerkung }); }}><Pencil className="h-3 w-3 text-muted-foreground" /></Button>
                      )}
                      <Button size="icon" variant="ghost" className="h-6 w-6"
                        title={r.quelle === "zeiterfassung" ? "Zeiterfassung-Eintrag löschen" : "Manuellen Eintrag löschen"}
                        onClick={async () => { if (await confirmDel()) deleteMutation.mutate(r); }}>
                        <Trash2 className="h-3 w-3 text-destructive" />
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {/* Neue manuelle Zeile */}
            <tr className="border-t-2 border-dashed">
              <td className="px-1 py-1">
                <Select value={newRow.bereich} onValueChange={v => setNewRow(p => ({ ...p, bereich: v, unterkategorie: UNTERKATEGORIEN[v]?.[0] || "" }))}>
                  <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>{BEREICHE.map(b => <SelectItem key={b} value={b}>{b}</SelectItem>)}</SelectContent>
                </Select>
              </td>
              <td className="px-1 py-1">
                <Select value={newRow.unterkategorie} onValueChange={v => setNewRow(p => ({ ...p, unterkategorie: v }))}>
                  <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>{(UNTERKATEGORIEN[newRow.bereich] || []).map((u: string) => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent>
                </Select>
              </td>
              <td className="px-1 py-1">
                <Select value={newRow.mitarbeiter_name} onValueChange={v => {
                  const satz = saetze.find((s: any) => s.ort === (newRow.bereich === "Planung/AVOR" ? "Avor" : newRow.bereich) && !s.maschinenpark);
                  setNewRow(p => ({ ...p, mitarbeiter_name: v, stundensatz: satz?.satz || p.stundensatz }));
                }}>
                  <SelectTrigger className="h-7 text-xs"><SelectValue placeholder="Mitarbeiter…" /></SelectTrigger>
                  <SelectContent>{mitarbeiter.map((m: any) => <SelectItem key={m.id} value={`${m.vorname} ${m.nachname}`}>{m.vorname} {m.nachname}</SelectItem>)}</SelectContent>
                </Select>
              </td>
              <td className="px-1 py-1"><Input type="date" className="h-7 text-xs" value={newRow.datum} onChange={e => setNewRow(p => ({ ...p, datum: e.target.value }))} /></td>
              <td className="px-1 py-1"><Input type="number" step="0.25" className="h-7 text-xs text-right" placeholder="Std." value={newRow.ist_stunden} onChange={e => setNewRow(p => ({ ...p, ist_stunden: e.target.value }))} /></td>
              <td className="px-1 py-1"><Input type="number" step="0.50" className="h-7 text-xs text-right" placeholder="Fr./h" value={newRow.stundensatz} onChange={e => setNewRow(p => ({ ...p, stundensatz: e.target.value }))} /></td>
              <td className="px-2 py-1 text-xs text-right font-mono">{chf(num(newRow.ist_stunden) * num(newRow.stundensatz))}</td>
              <td className="px-1 py-1"><Badge variant="secondary" className="text-xs">Manuell</Badge></td>
              <td className="px-1 py-1"><Button size="icon" variant="outline" className="h-7 w-7" onClick={() => addMutation.mutate()} disabled={!newRow.ist_stunden}><Plus className="h-3 w-3" /></Button></td>
            </tr>
            {/* Total */}
            {rows.length > 0 && (
              <tr className="bg-muted/30 font-semibold border-t">
                <td colSpan={4} className="px-2 py-2 text-xs font-semibold">Total IST-Stunden</td>
                <td className="px-2 py-2 text-xs text-right font-mono">{totalIst.toFixed(2)} h</td>
                <td className="px-2 py-2"></td>
                <td className="px-2 py-2 text-xs text-right font-mono">{chf(totalChf)}</td>
                <td colSpan={2}></td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <ConfirmDlg_NkStunden />
    </div>
  );
}


function NkMaterialBlock({ auftragId }: { auftragId: string }) {
  const { toast } = useToast();
  const { confirm: confirmDel, ConfirmDialog: ConfirmDlg_NkMaterial } = useConfirm();
  const today = new Date().toISOString().split("T")[0];
  const emptyRow = { bezeichnung: "", kategorie: "Material", lieferant: "", betrag_chf: "", datum: today, rechnung_nr: "", bemerkung: "" };
  const [newRow, setNewRow] = useState(emptyRow);
  const [editId, setEditId] = useState<string | null>(null);
  const [editRow, setEditRow] = useState<any>({});

  const { data: rows = [] } = useQuery<NkMaterial[]>({
    queryKey: ["/api/nk-material", auftragId],
    queryFn: async () => { const r = await apiRequest("GET", `/api/kalkulation/${auftragId}/nk-material`); return r.json(); },
  });

  const updateMutation = useMutation({
    mutationFn: async (id: string) => apiRequest("PUT", `/api/kalkulation/nk-material/${id}`, { ...editRow, betrag_chf: num(editRow.betrag_chf) }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/nk-material", auftragId] }); setEditId(null); setEditRow({}); toast({ title: "Zeile aktualisiert" }); },
    onError: (e: any) => toast({ title: "Fehler", description: e.message, variant: "destructive" }),
  });

  const addMutation = useMutation({
    mutationFn: async () => apiRequest("POST", `/api/kalkulation/${auftragId}/nk-material`, { ...newRow, betrag_chf: num(newRow.betrag_chf) }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/nk-material", auftragId] }); setNewRow(emptyRow); toast({ title: "IST-Material erfasst ✓" }); },
    onError: (err: any) => toast({ title: "Fehler beim Speichern", description: err?.message || "Unbekannter Fehler", variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiRequest("DELETE", `/api/kalkulation/nk-material/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/nk-material", auftragId] }),
  });

  const total = rows.reduce((s, r) => s + num(r.betrag_chf), 0);

  return (
    <div>
      <p className="text-xs text-muted-foreground mb-3">Effektiv eingekaufte Materialien — mit Belegnummer und Lieferant</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="bg-muted/30">
              <th className="text-left px-2 py-1.5 text-xs font-medium">Bezeichnung</th>
              <th className="text-left px-2 py-1.5 text-xs font-medium">Lieferant</th>
              <th className="text-left px-2 py-1.5 text-xs font-medium">Rechnungs-Nr.</th>
              <th className="text-left px-2 py-1.5 text-xs font-medium">Datum</th>
              <th className="text-right px-2 py-1.5 text-xs font-medium">Betrag CHF</th>
              <th className="px-2 py-1.5"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const isEditing = editId === r.id;
              return isEditing ? (
                <tr key={r.id || i} className="bg-blue-50 dark:bg-blue-950/30">
                  <td className="px-1 py-1"><Input className="h-7 text-xs" value={editRow.bezeichnung ?? ""} onChange={e => setEditRow((p: any) => ({ ...p, bezeichnung: e.target.value }))} /></td>
                  <td className="px-1 py-1"><Input className="h-7 text-xs" value={editRow.lieferant ?? ""} onChange={e => setEditRow((p: any) => ({ ...p, lieferant: e.target.value }))} /></td>
                  <td className="px-1 py-1"><Input className="h-7 text-xs" value={editRow.rechnung_nr ?? ""} onChange={e => setEditRow((p: any) => ({ ...p, rechnung_nr: e.target.value }))} /></td>
                  <td className="px-1 py-1"><Input type="date" className="h-7 text-xs" value={editRow.datum ?? ""} onChange={e => setEditRow((p: any) => ({ ...p, datum: e.target.value }))} /></td>
                  <td className="px-1 py-1"><Input type="number" className="h-7 text-xs text-right" value={editRow.betrag_chf ?? ""} onChange={e => setEditRow((p: any) => ({ ...p, betrag_chf: e.target.value }))} /></td>
                  <td className="px-1 py-1">
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" className="h-6 w-6 text-green-600" onClick={() => r.id && updateMutation.mutate(r.id)}><Check className="h-3 w-3" /></Button>
                      <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => { setEditId(null); setEditRow({}); }}><X className="h-3 w-3" /></Button>
                    </div>
                  </td>
                </tr>
              ) : (
                <tr key={r.id || i} className={i % 2 === 0 ? "bg-muted/10" : ""} onDoubleClick={() => { setEditId(r.id || null); setEditRow({ bezeichnung: r.bezeichnung, lieferant: r.lieferant, rechnung_nr: r.rechnung_nr, datum: r.datum, betrag_chf: r.betrag_chf }); }}>
                  <td className="px-2 py-1 text-xs font-medium">{r.bezeichnung}</td>
                  <td className="px-2 py-1 text-xs text-muted-foreground">{r.lieferant}</td>
                  <td className="px-2 py-1 text-xs font-mono text-muted-foreground">{r.rechnung_nr}</td>
                  <td className="px-2 py-1 text-xs font-mono">{r.datum}</td>
                  <td className="px-2 py-1 text-xs text-right font-mono font-semibold">{chf(r.betrag_chf)}</td>
                  <td className="px-1 py-1">
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => { setEditId(r.id || null); setEditRow({ bezeichnung: r.bezeichnung, lieferant: r.lieferant, rechnung_nr: r.rechnung_nr, datum: r.datum, betrag_chf: r.betrag_chf }); }}><Pencil className="h-3 w-3 text-muted-foreground" /></Button>
                      <Button size="icon" variant="ghost" className="h-6 w-6" onClick={async () => { if (r.id && await confirmDel()) deleteMutation.mutate(r.id); }}><Trash2 className="h-3 w-3 text-destructive" /></Button>
                    </div>
                  </td>
                </tr>
              );
            })}
            <tr className="border-t-2 border-dashed">
              <td className="px-1 py-1"><Input className="h-7 text-xs" placeholder="Bezeichnung" value={newRow.bezeichnung} onChange={e => setNewRow(p => ({ ...p, bezeichnung: e.target.value }))} /></td>
              <td className="px-1 py-1"><Input className="h-7 text-xs" placeholder="Lieferant" value={newRow.lieferant} onChange={e => setNewRow(p => ({ ...p, lieferant: e.target.value }))} /></td>
              <td className="px-1 py-1"><Input className="h-7 text-xs" placeholder="Rg.-Nr." value={newRow.rechnung_nr} onChange={e => setNewRow(p => ({ ...p, rechnung_nr: e.target.value }))} /></td>
              <td className="px-1 py-1"><Input type="date" className="h-7 text-xs" value={newRow.datum} onChange={e => setNewRow(p => ({ ...p, datum: e.target.value }))} /></td>
              <td className="px-1 py-1"><Input type="number" className="h-7 text-xs text-right" placeholder="CHF" value={newRow.betrag_chf} onChange={e => setNewRow(p => ({ ...p, betrag_chf: e.target.value }))} /></td>
              <td className="px-1 py-1"><Button size="icon" variant="outline" className="h-7 w-7" onClick={() => addMutation.mutate()} disabled={!newRow.bezeichnung || !newRow.betrag_chf}><Plus className="h-3 w-3" /></Button></td>
            </tr>
          </tbody>
          <tfoot>
            <tr className="bg-muted/20">
              <td colSpan={4} className="px-2 py-2 text-xs font-semibold">Total IST-Material</td>
              <td className="px-2 py-2 text-xs text-right font-mono font-semibold">{chf(total)}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>
      <ConfirmDlg_NkMaterial />
    </div>
  );
}

// ─── IST-Fremdleistungen Block ────────────────────────────────────────────────
function NkFremdBlock({ auftragId }: { auftragId: string }) {
  const { toast } = useToast();
  const { confirm: confirmDel, ConfirmDialog: ConfirmDlg_NkFremd } = useConfirm();
  const today = new Date().toISOString().split("T")[0];
  const emptyRow = { bezeichnung: "", lieferant: "", betrag_chf: "", datum: today, rechnung_nr: "" };
  const [newRow, setNewRow] = useState(emptyRow);
  const [editId, setEditId] = useState<string | null>(null);
  const [editRow, setEditRow] = useState<any>({});

  const { data: rows = [] } = useQuery<NkFremd[]>({
    queryKey: ["/api/nk-fremd", auftragId],
    queryFn: async () => { const r = await apiRequest("GET", `/api/kalkulation/${auftragId}/nk-fremd`); return r.json(); },
  });

  const updateMutation = useMutation({
    mutationFn: async (id: string) => apiRequest("PUT", `/api/kalkulation/nk-fremd/${id}`, { ...editRow, betrag_chf: num(editRow.betrag_chf) }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/nk-fremd", auftragId] }); setEditId(null); setEditRow({}); toast({ title: "Zeile aktualisiert" }); },
    onError: (e: any) => toast({ title: "Fehler", description: e.message, variant: "destructive" }),
  });

  const addMutation = useMutation({
    mutationFn: async () => apiRequest("POST", `/api/kalkulation/${auftragId}/nk-fremd`, { ...newRow, betrag_chf: num(newRow.betrag_chf) }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/nk-fremd", auftragId] }); setNewRow(emptyRow); toast({ title: "IST-Fremdleistung erfasst ✓" }); },
    onError: (err: any) => toast({ title: "Fehler beim Speichern", description: err?.message || "Unbekannter Fehler", variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiRequest("DELETE", `/api/kalkulation/nk-fremd/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/nk-fremd", auftragId] }),
  });

  const total = rows.reduce((s, r) => s + num(r.betrag_chf), 0);

  return (
    <div>
      <p className="text-xs text-muted-foreground mb-3">Effektiv bezahlte Fremdleistungen (Glaslieferant, Lackierer, Transport usw.)</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="bg-muted/30">
              <th className="text-left px-2 py-1.5 text-xs font-medium">Bezeichnung</th>
              <th className="text-left px-2 py-1.5 text-xs font-medium">Lieferant</th>
              <th className="text-left px-2 py-1.5 text-xs font-medium">Rechnungs-Nr.</th>
              <th className="text-left px-2 py-1.5 text-xs font-medium">Datum</th>
              <th className="text-right px-2 py-1.5 text-xs font-medium">Betrag CHF</th>
              <th className="px-2 py-1.5"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const isEditing = editId === r.id;
              return isEditing ? (
                <tr key={r.id || i} className="bg-blue-50 dark:bg-blue-950/30">
                  <td className="px-1 py-1"><Input className="h-7 text-xs" value={editRow.bezeichnung ?? ""} onChange={e => setEditRow((p: any) => ({ ...p, bezeichnung: e.target.value }))} /></td>
                  <td className="px-1 py-1"><Input className="h-7 text-xs" value={editRow.lieferant ?? ""} onChange={e => setEditRow((p: any) => ({ ...p, lieferant: e.target.value }))} /></td>
                  <td className="px-1 py-1"><Input className="h-7 text-xs" value={editRow.rechnung_nr ?? ""} onChange={e => setEditRow((p: any) => ({ ...p, rechnung_nr: e.target.value }))} /></td>
                  <td className="px-1 py-1"><Input type="date" className="h-7 text-xs" value={editRow.datum ?? ""} onChange={e => setEditRow((p: any) => ({ ...p, datum: e.target.value }))} /></td>
                  <td className="px-1 py-1"><Input type="number" className="h-7 text-xs text-right" value={editRow.betrag_chf ?? ""} onChange={e => setEditRow((p: any) => ({ ...p, betrag_chf: e.target.value }))} /></td>
                  <td className="px-1 py-1">
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" className="h-6 w-6 text-green-600" onClick={() => r.id && updateMutation.mutate(r.id)}><Check className="h-3 w-3" /></Button>
                      <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => { setEditId(null); setEditRow({}); }}><X className="h-3 w-3" /></Button>
                    </div>
                  </td>
                </tr>
              ) : (
                <tr key={r.id || i} className={i % 2 === 0 ? "bg-muted/10" : ""} onDoubleClick={() => { setEditId(r.id || null); setEditRow({ bezeichnung: r.bezeichnung, lieferant: r.lieferant, rechnung_nr: r.rechnung_nr, datum: r.datum, betrag_chf: r.betrag_chf }); }}>
                  <td className="px-2 py-1 text-xs font-medium">{r.bezeichnung}</td>
                  <td className="px-2 py-1 text-xs text-muted-foreground">{r.lieferant}</td>
                  <td className="px-2 py-1 text-xs font-mono text-muted-foreground">{r.rechnung_nr}</td>
                  <td className="px-2 py-1 text-xs font-mono">{r.datum}</td>
                  <td className="px-2 py-1 text-xs text-right font-mono font-semibold">{chf(r.betrag_chf)}</td>
                  <td className="px-1 py-1">
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => { setEditId(r.id || null); setEditRow({ bezeichnung: r.bezeichnung, lieferant: r.lieferant, rechnung_nr: r.rechnung_nr, datum: r.datum, betrag_chf: r.betrag_chf }); }}><Pencil className="h-3 w-3 text-muted-foreground" /></Button>
                      <Button size="icon" variant="ghost" className="h-6 w-6" onClick={async () => { if (r.id && await confirmDel()) deleteMutation.mutate(r.id); }}><Trash2 className="h-3 w-3 text-destructive" /></Button>
                    </div>
                  </td>
                </tr>
              );
            })}
            <tr className="border-t-2 border-dashed">
              <td className="px-1 py-1"><Input className="h-7 text-xs" placeholder="Bezeichnung" value={newRow.bezeichnung} onChange={e => setNewRow(p => ({ ...p, bezeichnung: e.target.value }))} /></td>
              <td className="px-1 py-1"><Input className="h-7 text-xs" placeholder="Lieferant" value={newRow.lieferant} onChange={e => setNewRow(p => ({ ...p, lieferant: e.target.value }))} /></td>
              <td className="px-1 py-1"><Input className="h-7 text-xs" placeholder="Rg.-Nr." value={newRow.rechnung_nr} onChange={e => setNewRow(p => ({ ...p, rechnung_nr: e.target.value }))} /></td>
              <td className="px-1 py-1"><Input type="date" className="h-7 text-xs" value={newRow.datum} onChange={e => setNewRow(p => ({ ...p, datum: e.target.value }))} /></td>
              <td className="px-1 py-1"><Input type="number" className="h-7 text-xs text-right" placeholder="CHF" value={newRow.betrag_chf} onChange={e => setNewRow(p => ({ ...p, betrag_chf: e.target.value }))} /></td>
              <td className="px-1 py-1"><Button size="icon" variant="outline" className="h-7 w-7" onClick={() => addMutation.mutate()} disabled={!newRow.bezeichnung || !newRow.betrag_chf}><Plus className="h-3 w-3" /></Button></td>
            </tr>
          </tbody>
          <tfoot>
            <tr className="bg-muted/20">
              <td colSpan={4} className="px-2 py-2 text-xs font-semibold">Total IST-Fremdleistungen</td>
              <td className="px-2 py-2 text-xs text-right font-mono font-semibold">{chf(total)}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>
      <ConfirmDlg_NkFremd />
    </div>
  );
}

// ─── IST-SOEK Block ───────────────────────────────────────────────────────────
function NkSoekBlock({ auftragId }: { auftragId: string }) {
  const { toast } = useToast();
  const { confirm: confirmDel, ConfirmDialog: ConfirmDlg_NkSoek } = useConfirm();
  const today = new Date().toISOString().split("T")[0];
  const emptyRow = { bezeichnung: "Verpflegung", anzahl: "", einheit: "Psch", preis_pro_einheit: "", datum: today };
  const [newRow, setNewRow] = useState(emptyRow);
  const [editId, setEditId] = useState<string | null>(null);
  const [editRow, setEditRow] = useState<any>({});

  const { data: rows = [] } = useQuery<NkSoek[]>({
    queryKey: ["/api/nk-soek", auftragId],
    queryFn: async () => { const r = await apiRequest("GET", `/api/kalkulation/${auftragId}/nk-soek`); return r.json(); },
  });

  const updateMutation = useMutation({
    mutationFn: async (id: string) => {
      const anzahl = num(editRow.anzahl), preis = num(editRow.preis_pro_einheit);
      return apiRequest("PUT", `/api/kalkulation/nk-soek/${id}`, { ...editRow, anzahl, preis_pro_einheit: preis, total_chf: anzahl * preis });
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/nk-soek", auftragId] }); setEditId(null); setEditRow({}); toast({ title: "Zeile aktualisiert" }); },
    onError: (e: any) => toast({ title: "Fehler", description: e.message, variant: "destructive" }),
  });

  const addMutation = useMutation({
    mutationFn: async () => {
      const anzahl = num(newRow.anzahl), preis = num(newRow.preis_pro_einheit);
      return apiRequest("POST", `/api/kalkulation/${auftragId}/nk-soek`, { ...newRow, anzahl, preis_pro_einheit: preis, total_chf: anzahl * preis });
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/nk-soek", auftragId] }); setNewRow(emptyRow); toast({ title: "IST-SOEK erfasst ✓" }); },
    onError: (err: any) => toast({ title: "Fehler beim Speichern", description: err?.message || "Unbekannter Fehler", variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiRequest("DELETE", `/api/kalkulation/nk-soek/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/nk-soek", auftragId] }),
  });

  // Spesen der Mitarbeiter mit Auftragsbezug (Finanzmanagement) zaehlen automatisch mit — netto ohne MWST.
  const { data: spesenRows = [] } = useQuery<any[]>({
    queryKey: ["/api/nk-spesen", auftragId],
    queryFn: async () => { const r = await apiRequest("GET", `/api/kalkulation/${auftragId}/nk-spesen`); return r.json(); },
  });
  const spesenTotal = spesenRows.reduce((s, r) => s + num(r.netto), 0);
  const total = rows.reduce((s, r) => s + num(r.total_chf), 0) + spesenTotal;

  return (
    <div>
      <p className="text-xs text-muted-foreground mb-3">Effektiv angefallene Spesen und Sonderkosten</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="bg-muted/30">
              <th className="text-left px-2 py-1.5 text-xs font-medium">Bezeichnung</th>
              <th className="text-right px-2 py-1.5 text-xs font-medium">Anzahl</th>
              <th className="text-left px-2 py-1.5 text-xs font-medium">Einheit</th>
              <th className="text-right px-2 py-1.5 text-xs font-medium">Fr./Einh.</th>
              <th className="text-left px-2 py-1.5 text-xs font-medium">Datum</th>
              <th className="text-right px-2 py-1.5 text-xs font-medium">Total CHF</th>
              <th className="px-2 py-1.5"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const isEditing = editId === r.id;
              return isEditing ? (
                <tr key={r.id || i} className="bg-blue-50 dark:bg-blue-950/30">
                  <td className="px-1 py-1">
                    <Select value={editRow.bezeichnung ?? "Verpflegung"} onValueChange={v => setEditRow((p: any) => ({ ...p, bezeichnung: v }))}>
                      <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>{SOEK_KATEGORIEN.map(k => <SelectItem key={k} value={k}>{k}</SelectItem>)}</SelectContent>
                    </Select>
                  </td>
                  <td className="px-1 py-1"><Input type="number" className="h-7 text-xs text-right" value={editRow.anzahl ?? ""} onChange={e => setEditRow((p: any) => ({ ...p, anzahl: e.target.value }))} /></td>
                  <td className="px-1 py-1">
                    <Select value={editRow.einheit ?? "Psch"} onValueChange={v => setEditRow((p: any) => ({ ...p, einheit: v }))}>
                      <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>{EINHEITEN.map(e => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent>
                    </Select>
                  </td>
                  <td className="px-1 py-1"><Input type="number" className="h-7 text-xs text-right" value={editRow.preis_pro_einheit ?? ""} onChange={e => setEditRow((p: any) => ({ ...p, preis_pro_einheit: e.target.value }))} /></td>
                  <td className="px-1 py-1"><Input type="date" className="h-7 text-xs" value={editRow.datum ?? ""} onChange={e => setEditRow((p: any) => ({ ...p, datum: e.target.value }))} /></td>
                  <td className="px-2 py-1 text-xs text-right font-mono font-semibold">{chf(num(editRow.anzahl) * num(editRow.preis_pro_einheit))}</td>
                  <td className="px-1 py-1">
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" className="h-6 w-6 text-green-600" onClick={() => r.id && updateMutation.mutate(r.id)}><Check className="h-3 w-3" /></Button>
                      <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => { setEditId(null); setEditRow({}); }}><X className="h-3 w-3" /></Button>
                    </div>
                  </td>
                </tr>
              ) : (
                <tr key={r.id || i} className={i % 2 === 0 ? "bg-muted/10" : ""} onDoubleClick={() => { setEditId(r.id || null); setEditRow({ bezeichnung: r.bezeichnung, anzahl: r.anzahl, einheit: r.einheit, preis_pro_einheit: r.preis_pro_einheit, datum: r.datum }); }}>
                  <td className="px-2 py-1 text-xs font-medium">{r.bezeichnung}</td>
                  <td className="px-2 py-1 text-xs text-right font-mono">{r.anzahl}</td>
                  <td className="px-2 py-1 text-xs">{r.einheit}</td>
                  <td className="px-2 py-1 text-xs text-right font-mono">{num(r.preis_pro_einheit).toFixed(2)}</td>
                  <td className="px-2 py-1 text-xs font-mono">{r.datum}</td>
                  <td className="px-2 py-1 text-xs text-right font-mono font-semibold">{chf(r.total_chf)}</td>
                  <td className="px-1 py-1">
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => { setEditId(r.id || null); setEditRow({ bezeichnung: r.bezeichnung, anzahl: r.anzahl, einheit: r.einheit, preis_pro_einheit: r.preis_pro_einheit, datum: r.datum }); }}><Pencil className="h-3 w-3 text-muted-foreground" /></Button>
                      <Button size="icon" variant="ghost" className="h-6 w-6" onClick={async () => { if (r.id && await confirmDel()) deleteMutation.mutate(r.id); }}><Trash2 className="h-3 w-3 text-destructive" /></Button>
                    </div>
                  </td>
                </tr>
              );
            })}
            <tr className="border-t-2 border-dashed">
              <td className="px-1 py-1">
                <Select value={newRow.bezeichnung} onValueChange={v => setNewRow(p => ({ ...p, bezeichnung: v }))}>
                  <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>{SOEK_KATEGORIEN.map(k => <SelectItem key={k} value={k}>{k}</SelectItem>)}</SelectContent>
                </Select>
              </td>
              <td className="px-1 py-1"><Input type="number" className="h-7 text-xs text-right" placeholder="Anz." value={newRow.anzahl} onChange={e => setNewRow(p => ({ ...p, anzahl: e.target.value }))} /></td>
              <td className="px-1 py-1">
                <Select value={newRow.einheit} onValueChange={v => setNewRow(p => ({ ...p, einheit: v }))}>
                  <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>{EINHEITEN.map(e => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent>
                </Select>
              </td>
              <td className="px-1 py-1"><Input type="number" className="h-7 text-xs text-right" placeholder="Fr." value={newRow.preis_pro_einheit} onChange={e => setNewRow(p => ({ ...p, preis_pro_einheit: e.target.value }))} /></td>
              <td className="px-1 py-1"><Input type="date" className="h-7 text-xs" value={newRow.datum} onChange={e => setNewRow(p => ({ ...p, datum: e.target.value }))} /></td>
              <td className="px-2 py-1 text-xs text-right font-mono">{chf(num(newRow.anzahl) * num(newRow.preis_pro_einheit))}</td>
              <td className="px-1 py-1"><Button size="icon" variant="outline" className="h-7 w-7" onClick={() => addMutation.mutate()} disabled={!newRow.anzahl}><Plus className="h-3 w-3" /></Button></td>
            </tr>
          </tbody>
          <tfoot>
            <tr className="bg-muted/20">
              <td colSpan={5} className="px-2 py-2 text-xs font-semibold">Total IST-SOEK{spesenRows.length > 0 ? " (inkl. Spesen)" : ""}</td>
              <td className="px-2 py-2 text-xs text-right font-mono font-semibold">{chf(total)}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>
      {spesenRows.length > 0 && (
        <div className="mt-4 rounded-md border p-3">
          <p className="text-xs font-semibold mb-1">Spesen aus dem Finanzmanagement (automatisch, netto ohne MWST)</p>
          <table className="w-full text-xs">
            <tbody>
              {spesenRows.map((z) => (
                <tr key={z.id} className="border-b last:border-0">
                  <td className="py-1 pr-2 font-mono">{z.datum}</td>
                  <td className="py-1 pr-2">{z.mitarbeiter} · {z.kategorie}{z.beschreibung ? ` · ${z.beschreibung}` : ""}</td>
                  <td className="py-1 pr-2 text-right font-mono text-muted-foreground">brutto {num(z.betrag).toFixed(2)}</td>
                  <td className="py-1 text-right font-mono font-semibold">{chf(num(z.netto))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-muted-foreground mt-1">Zum Ändern oder Löschen: Finanzmanagement, Spesen.</p>
        </div>
      )}
      <ConfirmDlg_NkSoek />
    </div>
  );
}

// ─── SOLL/IST Vergleich ───────────────────────────────────────────────────────
function SollIstVergleich({ auftragId }: { auftragId: string }) {
  const { data: vkStunden = [] } = useQuery<VkStunde[]>({ queryKey: ["/api/vk-stunden-all", auftragId], queryFn: async () => { const r = await apiRequest("GET", `/api/vorkalkulation/${auftragId}/stunden`); return r.json(); } });
  const { data: vkMat = [] } = useQuery<any[]>({ queryKey: ["/api/vk-hauptmaterial", auftragId], queryFn: async () => { const r = await apiRequest("GET", `/api/vorkalkulation/${auftragId}/material`); return r.json(); } });
  const { data: vkMatF = [] } = useQuery<any[]>({ queryKey: ["/api/vk-hauptmat-flaeche", auftragId], queryFn: async () => { const r = await apiRequest("GET", `/api/kalkulation/${auftragId}/hauptmaterial-flaeche`); return r.json(); } });
  const { data: vkHilf = [] } = useQuery<any[]>({ queryKey: ["/api/vk-hilfsmaterial", auftragId], queryFn: async () => { const r = await apiRequest("GET", `/api/kalkulation/${auftragId}/hilfsmaterial`); return r.json(); } });
  const { data: vkFremd = [] } = useQuery<any[]>({ queryKey: ["/api/vk-fremd", auftragId], queryFn: async () => { const r = await apiRequest("GET", `/api/vorkalkulation/${auftragId}/fremdleistungen`); return r.json(); } });
  const { data: vkSoek = [] } = useQuery<any[]>({ queryKey: ["/api/vk-soek", auftragId], queryFn: async () => { const r = await apiRequest("GET", `/api/vorkalkulation/${auftragId}/soek`); return r.json(); } });
  const { data: vkCfg } = useQuery<VkConfig>({ queryKey: ["/api/vk-config", auftragId], queryFn: async () => { const r = await apiRequest("GET", `/api/vorkalkulation/${auftragId}/config`); return r.json(); } });

  const { data: nkStunden = [] } = useQuery<NkStunde[]>({ queryKey: ["/api/nk-stunden", auftragId], queryFn: async () => { const r = await apiRequest("GET", `/api/kalkulation/${auftragId}/nk-stunden`); return r.json(); } });
  const { data: nkMat = [] } = useQuery<NkMaterial[]>({ queryKey: ["/api/nk-material", auftragId], queryFn: async () => { const r = await apiRequest("GET", `/api/kalkulation/${auftragId}/nk-material`); return r.json(); } });
  const { data: nkFremd = [] } = useQuery<NkFremd[]>({ queryKey: ["/api/nk-fremd", auftragId], queryFn: async () => { const r = await apiRequest("GET", `/api/kalkulation/${auftragId}/nk-fremd`); return r.json(); } });
  const { data: nkSoek = [] } = useQuery<NkSoek[]>({ queryKey: ["/api/nk-soek", auftragId], queryFn: async () => { const r = await apiRequest("GET", `/api/kalkulation/${auftragId}/nk-soek`); return r.json(); } });
  const { data: nkSpesen = [] } = useQuery<any[]>({ queryKey: ["/api/nk-spesen", auftragId], queryFn: async () => { const r = await apiRequest("GET", `/api/kalkulation/${auftragId}/nk-spesen`); return r.json(); } });
  const { data: auftrag } = useQuery<any>({ queryKey: ["/api/auftraege", auftragId], queryFn: async () => { const r = await apiRequest("GET", `/api/auftraege/${auftragId}`); return r.json(); } });
  // Rechnungen direkt aus der rechnungen-Tabelle (Source of Truth) statt aus dem
  // veralteten Spiegelfeld auftraege.rechnungs_betrag (kann NULL/veraltet sein, siehe Bug-Fix).
  const { data: rechnungenListe = [] } = useQuery<any[]>({ queryKey: ["/api/auftraege", auftragId, "rechnungen"], queryFn: async () => { const r = await apiRequest("GET", `/api/auftraege/${auftragId}/rechnungen`); return r.json(); } });

  // SOLL
  const sollStunden = vkStunden.reduce((s, r) => s + num(r.soll_stunden), 0);
  const sollLohn = vkStunden.reduce((s, r) => s + num(r.soll_stunden) * num(r.stundensatz), 0);
  const sollMat = vkMat.reduce((s, r) => s + num(r.total_chf), 0) + vkMatF.reduce((s, r) => s + num(r.total_chf), 0) + vkHilf.reduce((s, r) => s + num(r.total_chf), 0);
  const sollFremd = vkFremd.reduce((s, r) => s + num(r.total_chf), 0);
  const sollSoek = vkSoek.reduce((s, r) => s + num(r.total_chf), 0);
  const sollSelbstkosten = sollLohn + sollMat + sollFremd + sollSoek;
  // Einzige Berechnungsfunktion fuer die Vorkalkulations-Summe (Bug 2, final
  // konsolidiert) — siehe shared/schema.ts. Rabatt/Skonto werden gemaess
  // Firmen-Kalkulationslogik (Sheet 10, siehe VorkalkulationDetail) als
  // AUFSCHLAG behandelt, nicht abgezogen.
  const vkSoll = berechneVorkalkulationsAngebotspreis({
    selbstkosten: sollSelbstkosten,
    risiko_gewinn_prozent: num(vkCfg?.risiko_gewinn_prozent) || 10,
    rabatt_prozent: num(vkCfg?.rabatt_prozent),
    skonto_prozent: num(vkCfg?.skonto_prozent),
    mwst_prozent: num(vkCfg?.mwst_prozent) || 8.1,
  });
  const sollNetto = vkSoll.nettoAngebotspreis;
  const sollBrutto = vkSoll.bruttoAngebotspreis;

  // IST
  const istStunden = nkStunden.reduce((s, r) => s + num(r.ist_stunden), 0);
  const istLohn = nkStunden.reduce((s, r) => s + num(r.total_chf), 0);
  const istMat = nkMat.reduce((s, r) => s + num(r.betrag_chf), 0);
  const istFremd = nkFremd.reduce((s, r) => s + num(r.betrag_chf), 0);
  const istSoek = nkSoek.reduce((s, r) => s + num(r.total_chf), 0) + nkSpesen.reduce((s, r) => s + num(r.netto), 0);
  const istSelbstkosten = istLohn + istMat + istFremd + istSoek;
  const gewinnVerlust = sollNetto - istSelbstkosten;

  // Effektiver Gewinn: basiert auf dem tatsächlich fakturierten Rechnungsbetrag.
  // Quelle: rechnungen-Tabelle (Source of Truth) statt des veralteten/leeren
  // Spiegelfelds auftraege.rechnungs_betrag — gleiches Prinzip wie beim
  // Dashboard/Finanzen-Uebersicht-Fix (finanzenUebersichtZeilen). rechnungen.betrag
  // ist bereits netto (keine MWST-Ruckrechnung noetig), daher direkte Summe aller
  // Rechnungen dieses Auftrags.
  const rechnungsNettoIst = rechnungenListe.reduce((s, r) => s + num(r.betrag), 0);
  const hatRechnung = rechnungsNettoIst > 0;
  const gewinnEffektiv = rechnungsNettoIst - istSelbstkosten;

  // Pauschalbetrag-Feature: explizit im Datenmodell hinterlegt (auftraege.angebots_typ),
  // nicht mehr nur implizit ueber "existiert eine Vorkalkulation" abgeleitet. Bei
  // "pauschal" ist die Vorkalkulation grundsaetzlich nicht befuellt (keine Tabs noetig) —
  // die SOLL-basierte Prognose (Netto-Offertpreis SOLL - IST-Selbstkosten) waere hier
  // irrefuehrend (z.B. ein falscher "Verlust" in Hoehe der kompletten IST-Kosten), da
  // sollSelbstkosten 0 ist. Stattdessen zeigt die Prognose-Kachel den Pauschalbetrag als
  // Vergleichswert. Der effektive Gewinn (Kachel "Effektiv") bleibt davon unberuehrt und
  // basiert ohnehin direkt auf Rechnung minus IST-Kosten — funktioniert unveraendert fuer
  // Pauschalauftraege korrekt.
  const istPauschalauftrag = auftrag?.angebots_typ === "pauschal";
  const pauschalBetragBrutto = num(auftrag?.angebots_betrag);
  // Fallback fuer Alt-Auftraege ohne angebots_typ, die dennoch keine Vorkalkulation haben.
  const hatVorkalkulation = !istPauschalauftrag && sollSelbstkosten > 0;
  // Prognose-Vergleichswert bei Pauschalauftraegen: der Pauschalbetrag ist brutto (siehe
  // AuftragForm/Vorkalkulation, angebots_betrag wird ueberall als Bruttobetrag gefuehrt),
  // IST-Selbstkosten sind netto ohne MWST — fuer den Vergleich wird der Pauschalbetrag
  // auf netto zurueckgerechnet, damit Prognose und Effektiv-Kachel dieselbe Basis (netto)
  // verwenden.
  const mwstSatzPauschal = (num(vkCfg?.mwst_prozent) || 8.1) / 100;
  const pauschalBetragNetto = pauschalBetragBrutto > 0 ? pauschalBetragBrutto / (1 + mwstSatzPauschal) : 0;
  const gewinnVerlustPauschal = pauschalBetragNetto - istSelbstkosten;

  const Row = ({ label, soll, ist, unit = "CHF" }: { label: string; soll: number; ist: number; unit?: string }) => {
    const diff = ist - soll;
    const isOver = diff > 0;
    return (
      <div className="grid grid-cols-4 gap-2 py-2 border-b border-muted last:border-0 items-center">
        <div className="text-xs font-medium">{label}</div>
        <div className="text-xs text-right font-mono">{unit === "h" ? soll.toFixed(2) + " h" : chf(soll)}</div>
        <div className="text-xs text-right font-mono">{unit === "h" ? ist.toFixed(2) + " h" : chf(ist)}</div>
        <div className={`text-xs text-right font-mono flex items-center justify-end gap-1 ${isOver ? "text-red-600" : "text-green-600"}`}>
          {isOver ? <TrendingUp className="h-3 w-3" /> : ist === 0 ? <Minus className="h-3 w-3 text-muted-foreground" /> : <TrendingDown className="h-3 w-3" />}
          {unit === "h" ? Math.abs(diff).toFixed(2) + " h" : chf(Math.abs(diff))}
          {diff !== 0 && <span className="text-xs">({isOver ? "+" : "-"})</span>}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Pauschalauftrag: klar erkennbarer Hinweis statt einer leeren/fehlenden
          Vorkalkulations-Ansicht (Pauschalbetrag-Feature). */}
      {istPauschalauftrag && (
        <Card className="p-4 border-2" style={{ borderColor: "#e8620a", background: "rgba(232, 98, 10, 0.06)" }}>
          <div className="flex items-center gap-3">
            <Coins className="h-6 w-6 shrink-0" style={{ color: "#e8620a" }} />
            <div className="flex-1">
              <h3 className="font-semibold text-sm" style={{ color: "#e8620a" }}>
                Pauschalauftrag — Angebotspreis {chf(pauschalBetragBrutto)} (brutto)
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Für diesen Auftrag wurde bewusst keine detaillierte Vorkalkulation erfasst,
                sondern ein fixer Pauschalbetrag vereinbart. Der SOLL/IST-Stunden- und
                Kostenvergleich unten bezieht sich daher nur auf die IST-Werte; als
                Vergleichswert für die Prognose dient der Pauschalbetrag (siehe Kachel unten).
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* Stunden-Vergleich nach Bereich */}
      <Card className="p-4">
        <h3 className="font-semibold text-sm mb-3 flex items-center gap-2"><Clock className="h-4 w-4" />Stunden SOLL/IST nach Bereich</h3>
        {BEREICHE.map(bereich => {
          const sollH = vkStunden.filter(r => r.bereich === bereich || r.ort === (bereich === "Planung/AVOR" ? "Avor" : bereich)).reduce((s, r) => s + num(r.soll_stunden), 0);
          const istH = nkStunden.filter(r => r.bereich === bereich).reduce((s, r) => s + num(r.ist_stunden), 0);
          const diff = istH - sollH;
          const bereichColor: Record<string, string> = { "Planung/AVOR": "#1a3a6b", "Werkstatt": "#6b4c2a", "Montage": "#e8620a" };
          return (
            <div key={bereich} className="flex items-center gap-3 py-2 border-b border-muted last:border-0">
              <div className="w-2 h-2 rounded-full" style={{ backgroundColor: bereichColor[bereich] }}></div>
              <div className="flex-1 text-xs font-medium">{bereich}</div>
              <div className="text-xs font-mono text-muted-foreground">SOLL: {sollH.toFixed(2)} h</div>
              <div className="text-xs font-mono">IST: {istH.toFixed(2)} h</div>
              <div className={`text-xs font-mono font-semibold ${diff > 0 ? "text-red-600" : "text-green-600"}`}>
                {diff > 0 ? "+" : ""}{diff.toFixed(2)} h
              </div>
            </div>
          );
        })}
      </Card>

      {/* Kosten-Vergleich */}
      <Card className="p-4">
        <h3 className="font-semibold text-sm mb-3 flex items-center gap-2"><BarChart3 className="h-4 w-4" />Kosten SOLL/IST</h3>
        <div className="grid grid-cols-4 gap-2 pb-2 border-b border-muted mb-1">
          <div className="text-xs text-muted-foreground font-medium">Position</div>
          <div className="text-xs text-muted-foreground text-right font-medium">SOLL (VK)</div>
          <div className="text-xs text-muted-foreground text-right font-medium">IST (NK)</div>
          <div className="text-xs text-muted-foreground text-right font-medium">Differenz</div>
        </div>
        <Row label="Lohneinzelkosten (Stunden)" soll={sollLohn} ist={istLohn} />
        <Row label="Stunden" soll={sollStunden} ist={istStunden} unit="h" />
        <Row label="Material (Haupt + Hilfs)" soll={sollMat} ist={istMat} />
        <Row label="Fremdleistungen" soll={sollFremd} ist={istFremd} />
        <Row label="SOEK / Spesen" soll={sollSoek} ist={istSoek} />
        <div className="grid grid-cols-4 gap-2 pt-3 mt-1">
          <div className="text-xs font-bold">Selbstkosten</div>
          <div className="text-xs text-right font-mono font-bold">{chf(sollSelbstkosten)}</div>
          <div className="text-xs text-right font-mono font-bold">{chf(istSelbstkosten)}</div>
          <div className={`text-xs text-right font-mono font-bold ${istSelbstkosten > sollSelbstkosten ? "text-red-600" : "text-green-600"}`}>
            {chf(Math.abs(istSelbstkosten - sollSelbstkosten))}
          </div>
        </div>
      </Card>

      {/* Gewinn/Verlust — Prognose bei Pauschalauftraegen: Vergleichswert ist der
          vereinbarte Pauschalbetrag, NICHT eine (nicht vorhandene) Vorkalkulation. Klar
          als Pauschalpreis beschriftet, damit keine Verwechslung mit einer SOLL-Vorkalkulation
          entsteht (Pauschalbetrag-Feature). */}
      {istPauschalauftrag && pauschalBetragBrutto > 0 && (
      <Card className="p-4" style={{ borderColor: gewinnVerlustPauschal >= 0 ? "#16a34a" : "#dc2626", borderWidth: 2 }}>
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-sm flex items-center gap-2">
              {gewinnVerlustPauschal >= 0 ? <CheckCircle2 className="h-5 w-5 text-green-600" /> : <AlertTriangle className="h-5 w-5 text-red-600" />}
              {gewinnVerlustPauschal >= 0 ? "Gewinn" : "Verlust"} — Prognose (Pauschalpreis)
            </h3>
            <p className="text-xs text-muted-foreground mt-1">Pauschal-Angebotspreis netto (kein Vorkalkulations-SOLL) − IST-Selbstkosten</p>
          </div>
          <div className={`text-2xl font-bold font-mono ${gewinnVerlustPauschal >= 0 ? "text-green-700" : "text-red-700"}`}>
            {gewinnVerlustPauschal >= 0 ? "+" : ""}{chf(gewinnVerlustPauschal)}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-4 mt-4 pt-4 border-t">
          <div className="text-center">
            <div className="text-xs text-muted-foreground">Pauschalpreis netto</div>
            <div className="font-mono font-semibold text-sm">{chf(pauschalBetragNetto)}</div>
            <div className="text-[10px] text-muted-foreground mt-0.5">({chf(pauschalBetragBrutto)} brutto)</div>
          </div>
          <div className="text-center">
            <div className="text-xs text-muted-foreground">IST Selbstkosten</div>
            <div className="font-mono font-semibold text-sm">{chf(istSelbstkosten)}</div>
          </div>
          <div className="text-center">
            <div className="text-xs text-muted-foreground">Marge %</div>
            <div className={`font-mono font-semibold text-sm ${gewinnVerlustPauschal >= 0 ? "text-green-700" : "text-red-700"}`}>
              {pauschalBetragNetto > 0 ? ((gewinnVerlustPauschal / pauschalBetragNetto) * 100).toFixed(1) + " %" : "—"}
            </div>
          </div>
        </div>
      </Card>
      )}

      {/* Gewinn/Verlust — Prognose (nur bei vorhandener Vorkalkulation, siehe Bug/Feature 4) */}
      {hatVorkalkulation && (
      <Card className="p-4" style={{ borderColor: gewinnVerlust >= 0 ? "#16a34a" : "#dc2626", borderWidth: 2 }}>
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-sm flex items-center gap-2">
              {gewinnVerlust >= 0 ? <CheckCircle2 className="h-5 w-5 text-green-600" /> : <AlertTriangle className="h-5 w-5 text-red-600" />}
              {gewinnVerlust >= 0 ? "Gewinn" : "Verlust"} — Prognose
            </h3>
            <p className="text-xs text-muted-foreground mt-1">Netto-Offertpreis (SOLL) − IST-Selbstkosten</p>
          </div>
          <div className={`text-2xl font-bold font-mono ${gewinnVerlust >= 0 ? "text-green-700" : "text-red-700"}`}>
            {gewinnVerlust >= 0 ? "+" : ""}{chf(gewinnVerlust)}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-4 mt-4 pt-4 border-t">
          <div className="text-center">
            <div className="text-xs text-muted-foreground">Offertpreis netto SOLL</div>
            <div className="font-mono font-semibold text-sm">{chf(sollNetto)}</div>
          </div>
          <div className="text-center">
            <div className="text-xs text-muted-foreground">IST Selbstkosten</div>
            <div className="font-mono font-semibold text-sm">{chf(istSelbstkosten)}</div>
          </div>
          <div className="text-center">
            <div className="text-xs text-muted-foreground">Marge %</div>
            <div className={`font-mono font-semibold text-sm ${gewinnVerlust >= 0 ? "text-green-700" : "text-red-700"}`}>
              {sollNetto > 0 ? ((gewinnVerlust / sollNetto) * 100).toFixed(1) + " %" : "—"}
            </div>
          </div>
        </div>
      </Card>
      )}

      {/* Effektiver Gewinn (basiert auf tatsächlich gestellten Rechnungen) */}
      {hatRechnung && (
        <Card className="p-4" style={{ borderColor: gewinnEffektiv >= 0 ? "#16a34a" : "#dc2626", borderWidth: 2 }}>
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-sm flex items-center gap-2">
                {gewinnEffektiv >= 0 ? <CheckCircle2 className="h-5 w-5 text-green-600" /> : <AlertTriangle className="h-5 w-5 text-red-600" />}
                {gewinnEffektiv >= 0 ? "Gewinn" : "Verlust"} — Effektiv (Rechnung)
              </h3>
              <p className="text-xs text-muted-foreground mt-1">Rechnungsbetrag netto (IST) − IST-Selbstkosten</p>
            </div>
            <div className={`text-2xl font-bold font-mono ${gewinnEffektiv >= 0 ? "text-green-700" : "text-red-700"}`}>
              {gewinnEffektiv >= 0 ? "+" : ""}{chf(gewinnEffektiv)}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4 mt-4 pt-4 border-t">
            <div className="text-center">
              <div className="text-xs text-muted-foreground">Rechnungsbetrag netto</div>
              <div className="font-mono font-semibold text-sm">{chf(rechnungsNettoIst)}</div>
            </div>
            <div className="text-center">
              <div className="text-xs text-muted-foreground">IST Selbstkosten</div>
              <div className="font-mono font-semibold text-sm">{chf(istSelbstkosten)}</div>
            </div>
            <div className="text-center">
              <div className="text-xs text-muted-foreground">Marge %</div>
              <div className={`font-mono font-semibold text-sm ${gewinnEffektiv >= 0 ? "text-green-700" : "text-red-700"}`}>
                {rechnungsNettoIst > 0 ? ((gewinnEffektiv / rechnungsNettoIst) * 100).toFixed(1) + " %" : "—"}
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* Weder Vorkalkulation noch Pauschalbetrag noch Rechnung vorhanden: freundlicher
          Hinweis statt leerer Flaeche (Pauschalbetrag-Feature). */}
      {!hatVorkalkulation && !hatRechnung && !(istPauschalauftrag && pauschalBetragBrutto > 0) && (
        <Card className="p-4 text-sm text-muted-foreground text-center">
          {istPauschalauftrag
            ? "Pauschalauftrag ohne hinterlegten Angebotsbetrag und noch keine Rechnung gestellt. Bitte im Auftrag den Pauschalbetrag erfassen."
            : "Keine Vorkalkulation vorhanden und noch keine Rechnung gestellt. Sobald eine Rechnung erfasst ist, wird hier der effektive Gewinn (Rechnungsbetrag − IST-Kosten) angezeigt."}
        </Card>
      )}
    </div>
  );
}

// ─── Hauptseite ───────────────────────────────────────────────────────────────
export default function NachkalkulationDetail() {
  const { id } = useParams<{ id: string }>();
  const { toast } = useToast();
  const [pdfLoading, setPdfLoading] = useState(false);

  const handlePdfDownload = async () => {
    if (!id) return;
    setPdfLoading(true);
    await downloadKalkulationPdf(id, "nachkalkulation", toast);
    setPdfLoading(false);
  };

  const { data: auftrag } = useQuery<any>({
    queryKey: ["/api/auftraege", id],
    queryFn: async () => { const r = await apiRequest("GET", `/api/auftraege/${id}`); return r.json(); },
  });

  const nachkalkulationAbschliessen = useMutation({
    mutationFn: async () => {
      const r = await apiRequest("PATCH", `/api/nachkalkulation/${id}/status`, { status: "abgeschlossen" });
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard/offene-nachkalkulation"] });
      toast({ title: "Nachkalkulation abgeschlossen", description: "Der Auftrag gilt als vollständig nachkalkuliert." });
    },
    onError: async (error: any) => {
      let description = "Die Nachkalkulation konnte nicht abgeschlossen werden.";
      if (error?.message) description = error.message;
      toast({ title: "Abschluss nicht möglich", description, variant: "destructive" });
    },
  });
  const nachkalkulationStatus = auftrag?.nachkalkulation_status || "nicht_begonnen";

  if (!id) return <div className="p-6 text-muted-foreground">Kein Auftrag angegeben.</div>;

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <Link href={`/auftraege/${id}`}>
          <Button variant="outline" size="sm"><ArrowLeft className="h-4 w-4 mr-1" />Zurück zum Auftrag</Button>
        </Link>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5" style={{ color: "#e8620a" }} />
            <h1 className="text-lg font-bold" style={{ fontFamily: "var(--font-display)", color: "#e8620a" }}>Nachkalkulation</h1>
            {auftrag && <Badge variant="outline" className="font-mono">{auftrag.auftragsnummer} · {auftrag.titel}</Badge>}
            {auftrag?.angebots_typ === "pauschal" && (
              <Badge className="gap-1" style={{ backgroundColor: "#e8620a", color: "white" }}>
                <Coins className="h-3 w-3" />Pauschalauftrag
              </Badge>
            )}
            <Badge
              variant="outline"
              className={nachkalkulationStatus === "abgeschlossen"
                ? "border-green-200 bg-green-50 text-green-800"
                : nachkalkulationStatus === "in_bearbeitung"
                  ? "border-amber-200 bg-amber-50 text-amber-800"
                  : "border-slate-200 bg-slate-50 text-slate-700"}
            >
              {nachkalkulationStatus === "abgeschlossen"
                ? "Nachkalkulation abgeschlossen"
                : nachkalkulationStatus === "in_bearbeitung"
                  ? "Nachkalkulation in Bearbeitung"
                  : "Nachkalkulation nicht begonnen"}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">IST-Werte erfassen und mit der Vorkalkulation vergleichen</p>
        </div>
        <Link href={`/vorkalkulation/${id}`}>
          <Button variant="outline" size="sm"><ArrowLeft className="h-4 w-4 mr-1" />Zur Vorkalkulation</Button>
        </Link>
        <Button variant="outline" size="sm" onClick={handlePdfDownload} disabled={pdfLoading} style={{ borderColor: "#e8620a", color: "#e8620a" }}>
          <FileDown className="h-4 w-4 mr-1" />
          {pdfLoading ? "PDF..." : "PDF herunterladen"}
        </Button>
        {nachkalkulationStatus !== "abgeschlossen" && (
          <Button
            size="sm"
            onClick={() => nachkalkulationAbschliessen.mutate()}
            disabled={nachkalkulationAbschliessen.isPending}
            className="bg-green-700 hover:bg-green-800"
          >
            <CheckCircle2 className="h-4 w-4 mr-1" />
            {nachkalkulationAbschliessen.isPending ? "Wird abgeschlossen..." : "Nachkalkulation abschliessen"}
          </Button>
        )}
      </div>

      <Tabs defaultValue="vergleich" className="w-full">
        <TabsList className="flex flex-wrap gap-1 p-1 h-auto">
          <TabsTrigger value="vergleich" className="text-xs flex items-center gap-1">
            <BarChart3 className="h-3 w-3" />SOLL/IST Vergleich
          </TabsTrigger>
          <TabsTrigger value="stunden" className="text-xs flex items-center gap-1">
            <Clock className="h-3 w-3" />IST-Stunden
          </TabsTrigger>
          <TabsTrigger value="material" className="text-xs flex items-center gap-1">
            <Package className="h-3 w-3" />IST-Material
          </TabsTrigger>
          <TabsTrigger value="fremd" className="text-xs flex items-center gap-1">
            <Wrench className="h-3 w-3" />IST-Fremdleistungen
          </TabsTrigger>
          <TabsTrigger value="soek" className="text-xs flex items-center gap-1">
            <Receipt className="h-3 w-3" />IST-SOEK
          </TabsTrigger>
        </TabsList>

        <TabsContent value="vergleich" className="mt-4">
          <SollIstVergleich auftragId={id} />
        </TabsContent>

        <TabsContent value="stunden" className="mt-4">
          <Card className="p-4">
            <h2 className="font-semibold text-sm mb-3 flex items-center gap-2"><Clock className="h-4 w-4" style={{ color: "#e8620a" }} />IST-Stunden (Zeiterfassung + Manuell)</h2>
            <NkStundenBlock auftragId={id} />
          </Card>
        </TabsContent>

        <TabsContent value="material" className="mt-4">
          <Card className="p-4">
            <h2 className="font-semibold text-sm mb-3 flex items-center gap-2"><Package className="h-4 w-4" style={{ color: "#e8620a" }} />IST-Material (effektiv eingekauft)</h2>
            <NkMaterialBlock auftragId={id} />
          </Card>
        </TabsContent>

        <TabsContent value="fremd" className="mt-4">
          <Card className="p-4">
            <h2 className="font-semibold text-sm mb-3 flex items-center gap-2"><Wrench className="h-4 w-4" style={{ color: "#e8620a" }} />IST-Fremdleistungen (effektiv bezahlt)</h2>
            <NkFremdBlock auftragId={id} />
          </Card>
        </TabsContent>

        <TabsContent value="soek" className="mt-4">
          <Card className="p-4">
            <h2 className="font-semibold text-sm mb-3 flex items-center gap-2"><Receipt className="h-4 w-4" style={{ color: "#e8620a" }} />IST-SOEK / Spesen (effektiv angefallen)</h2>
            <NkSoekBlock auftragId={id} />
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
