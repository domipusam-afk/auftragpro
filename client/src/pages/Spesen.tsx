/**
 * Spesen — Auslagen von Mitarbeitern erfassen und als ausbezahlt abhaken.
 * "Abhaken" setzt das Auszahlungsdatum; ausbezahlte Einträge können erst nach Entfernen des Hakens gelöscht werden.
 */
import { useMemo, useRef, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { HandCoins, Plus, Trash2, CheckCircle2, Circle, Paperclip, FileText } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useConfirm } from "@/hooks/use-confirm";
import { formatCHF, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useFirmen } from "@/lib/firmen";
import { belegVorbereiten, belegOeffnen } from "@/lib/belegDatei";
import type { Auftrag } from "@shared/schema";

interface Spese {
  id: string;
  mitarbeiter: string;
  datum: string;
  kategorie: string;
  beschreibung: string;
  betrag: number;
  mwst_satz?: number;
  hat_beleg?: boolean;
  waehrung: string;
  auftrag_id?: string | null;
  firma_nr?: number;
  ausbezahlt_am?: string | null;
}

interface Mitarbeiter { id: string; vorname: string; nachname: string; status?: string; }

const KATEGORIEN = ["Material", "Fahrt / Reise", "Verpflegung", "Parkplatz", "Werkzeug", "Übriges"];

const MWST_SAETZE = [
  { wert: "8.1", text: "8.1 % (Normalsatz)" },
  { wert: "2.6", text: "2.6 % (Lebensmittel)" },
  { wert: "3.8", text: "3.8 % (Übernachtung)" },
  { wert: "0", text: "Keine MWST auf dem Beleg" },
];

const heute = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });

export default function Spesen() {
  const { toast } = useToast();
  const { confirm, ConfirmDialog } = useConfirm();
  const [mitarbeiterName, setMitarbeiterName] = useState("");
  const [datum, setDatum] = useState(heute());
  const [kategorie, setKategorie] = useState("Material");
  const [betrag, setBetrag] = useState("");
  const [beschreibung, setBeschreibung] = useState("");
  const [auftragId, setAuftragId] = useState("none");
  const firmen = useFirmen();
  const [firmaNr, setFirmaNr] = useState<1 | 2>(1);
  const [mwstSatz, setMwstSatz] = useState("8.1");
  const [beleg, setBeleg] = useState<File | null>(null);
  const belegInput = useRef<HTMLInputElement>(null);
  const nachtragenId = useRef<string | null>(null);
  const nachtragenInput = useRef<HTMLInputElement>(null);
  const [filterStatus, setFilterStatus] = useState<"offen" | "ausbezahlt" | "alle">("offen");
  const [filterMitarbeiter, setFilterMitarbeiter] = useState("alle");

  const { data: spesen = [], isLoading } = useQuery<Spese[]>({
    queryKey: ["/api/spesen"],
    queryFn: () => apiRequest("GET", "/api/spesen").then((r) => r.json()),
  });
  const { data: mitarbeiter = [] } = useQuery<Mitarbeiter[]>({
    queryKey: ["/api/mitarbeiter"],
    queryFn: () => apiRequest("GET", "/api/mitarbeiter").then((r) => r.json()),
  });
  const { data: auftraege = [] } = useQuery<Auftrag[]>({
    queryKey: ["/api/auftraege"],
    queryFn: () => apiRequest("GET", "/api/auftraege").then((r) => r.json()),
  });

  const mitarbeiterNamen = useMemo(
    () => (Array.isArray(mitarbeiter) ? mitarbeiter : [])
      .filter((m) => m.status !== "inaktiv")
      .map((m) => `${m.vorname} ${m.nachname}`.trim()),
    [mitarbeiter],
  );

  const fehlerText = async (e: unknown) => {
    const msg = e instanceof Error ? e.message : String(e);
    return msg.replace(/^\d+:\s*/, "");
  };

  const belegSpeichern = async (id: string, file: File) => {
    const daten = await belegVorbereiten(file);
    await apiRequest("PUT", `/api/spesen/${id}/beleg`, daten);
    queryClient.invalidateQueries({ queryKey: ["/api/spesen"] });
      queryClient.invalidateQueries({ queryKey: ["/api/nk-spesen"] });
  };

  const addMutation = useMutation({
    mutationFn: async () => {
      const r = await apiRequest("POST", "/api/spesen", {
        mitarbeiter: mitarbeiterName,
        datum,
        kategorie,
        betrag,
        mwst_satz: mwstSatz,
        beschreibung,
        auftrag_id: auftragId === "none" ? null : auftragId,
        firma_nr: firmaNr,
      });
      const neu = await r.json();
      let belegFehler: string | null = null;
      if (beleg) {
        try { await belegSpeichern(neu.id, beleg); } catch (e) { belegFehler = await fehlerText(e); }
      }
      return { belegFehler };
    },
    onSuccess: ({ belegFehler }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/spesen"] });
      queryClient.invalidateQueries({ queryKey: ["/api/nk-spesen"] });
      setBetrag(""); setBeschreibung(""); setAuftragId("none"); setBeleg(null);
      if (belegInput.current) belegInput.current.value = "";
      if (belegFehler) toast({ title: "Spesen erfasst, aber der Beleg fehlt", description: `${belegFehler} Du kannst ihn in der Liste nachtragen.`, variant: "destructive" });
      else toast({ title: "Spesen erfasst" });
    },
    onError: async (e) => toast({ title: "Fehler beim Speichern", description: await fehlerText(e), variant: "destructive" }),
  });

  const belegNachtragen = async (file: File) => {
    const id = nachtragenId.current;
    if (!id) return;
    try {
      await belegSpeichern(id, file);
      toast({ title: "Beleg gespeichert" });
    } catch (e) {
      toast({ title: "Beleg nicht gespeichert", description: await fehlerText(e), variant: "destructive" });
    }
  };

  const belegAnsehen = async (id: string) => {
    const fenster = window.open("", "_blank");
    try {
      const r = await apiRequest("GET", `/api/spesen/${id}/beleg`);
      belegOeffnen(fenster, await r.json());
    } catch (e) {
      fenster?.close();
      toast({ title: "Beleg nicht verfügbar", description: await fehlerText(e), variant: "destructive" });
    }
  };

  const belegEntfernen = useMutation({
    mutationFn: (id: string) => apiRequest("DELETE", `/api/spesen/${id}/beleg`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/spesen"] });
      queryClient.invalidateQueries({ queryKey: ["/api/nk-spesen"] });
      toast({ title: "Beleg entfernt" });
    },
    onError: async (e) => toast({ title: "Fehler", description: await fehlerText(e), variant: "destructive" }),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, ausbezahlt }: { id: string; ausbezahlt: boolean }) =>
      apiRequest("PATCH", `/api/spesen/${id}`, { ausbezahlt }),
    onSuccess: (_d, v) => {
      queryClient.invalidateQueries({ queryKey: ["/api/spesen"] });
      queryClient.invalidateQueries({ queryKey: ["/api/nk-spesen"] });
      toast({ title: v.ausbezahlt ? "Als ausbezahlt abgehakt" : "Haken entfernt" });
    },
    onError: async (e) => toast({ title: "Fehler", description: await fehlerText(e), variant: "destructive" }),
  });

  const delMutation = useMutation({
    mutationFn: (id: string) => apiRequest("DELETE", `/api/spesen/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/spesen"] });
      queryClient.invalidateQueries({ queryKey: ["/api/nk-spesen"] });
      toast({ title: "Spesen gelöscht" });
    },
    onError: async (e) => toast({ title: "Löschen nicht möglich", description: await fehlerText(e), variant: "destructive" }),
  });

  const liste = Array.isArray(spesen) ? spesen : [];
  const gefiltert = liste.filter((s) =>
    (filterStatus === "alle" || (filterStatus === "offen" ? !s.ausbezahlt_am : !!s.ausbezahlt_am)) &&
    (filterMitarbeiter === "alle" || s.mitarbeiter === filterMitarbeiter));

  const offenTotal = liste.filter((s) => !s.ausbezahlt_am).reduce((sum, s) => sum + Number(s.betrag || 0), 0);
  const ausbezahltTotal = liste.filter((s) => !!s.ausbezahlt_am).reduce((sum, s) => sum + Number(s.betrag || 0), 0);
  const offenProMitarbeiter = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of liste) if (!s.ausbezahlt_am) map.set(s.mitarbeiter, (map.get(s.mitarbeiter) || 0) + Number(s.betrag || 0));
    return Array.from(map.entries());
  }, [liste]);

  const getAuftragTitel = (id?: string | null) => {
    if (!id) return null;
    const a = auftraege.find((x) => x.id === id);
    return a ? `${a.nr} — ${a.titel}` : null;
  };

  const alleNamen = Array.from(new Set([...mitarbeiterNamen, ...liste.map((s) => s.mitarbeiter)]));

  return (
    <div className="p-4 md:p-8 max-w-5xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ background: "#1a3a6b" }}>
          <HandCoins className="h-5 w-5 text-white" />
        </div>
        <div>
          <h1 className="text-2xl font-bold" style={{ fontFamily: "var(--font-display)" }}>Spesen</h1>
          <p className="text-sm text-muted-foreground">Auslagen der Mitarbeiter erfassen und als ausbezahlt abhaken</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Noch auszuzahlen</p>
          <p className="text-xl font-bold text-red-600" data-testid="spesen-offen-total">{formatCHF(offenTotal)}</p>
          {offenProMitarbeiter.length > 0 && (
            <p className="text-xs text-muted-foreground mt-1">
              {offenProMitarbeiter.map(([name, summe]) => `${name}: ${formatCHF(summe)}`).join(" · ")}
            </p>
          )}
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Bereits ausbezahlt (gesamt)</p>
          <p className="text-xl font-bold text-green-600">{formatCHF(ausbezahltTotal)}</p>
        </Card>
      </div>

      <Card className="p-5 space-y-3">
        <p className="text-sm font-semibold">Neue Spesen erfassen</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label className="text-xs">Mitarbeiter</Label>
            <Select value={mitarbeiterName} onValueChange={setMitarbeiterName}>
              <SelectTrigger data-testid="spesen-mitarbeiter"><SelectValue placeholder="Auswählen…" /></SelectTrigger>
              <SelectContent>
                {mitarbeiterNamen.map((n) => <SelectItem key={n} value={n}>{n}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Datum der Auslage</Label>
            <Input type="date" value={datum} onChange={(e) => setDatum(e.target.value)} />
          </div>
          <div>
            <Label className="text-xs">Kategorie</Label>
            <Select value={kategorie} onValueChange={setKategorie}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {KATEGORIEN.map((k) => <SelectItem key={k} value={k}>{k}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Betrag (CHF, inkl. MWST laut Beleg)</Label>
            <Input value={betrag} onChange={(e) => setBetrag(e.target.value)} placeholder="0.00" inputMode="decimal" data-testid="spesen-betrag" />
          </div>
          <div>
            <Label className="text-xs">MWST-Satz auf dem Beleg</Label>
            <Select value={mwstSatz} onValueChange={setMwstSatz}>
              <SelectTrigger data-testid="spesen-mwst"><SelectValue /></SelectTrigger>
              <SelectContent>
                {MWST_SAETZE.map((m) => <SelectItem key={m.wert} value={m.wert}>{m.text}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Auftrag (optional)</Label>
            <Select value={auftragId} onValueChange={setAuftragId}>
              <SelectTrigger><SelectValue placeholder="Kein Auftrag" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">— Kein Auftrag —</SelectItem>
                {auftraege.map((a) => <SelectItem key={a.id} value={a.id}>{a.nr} — {a.titel}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {firmen.hatZweiteFirma && (
            <div>
              <Label className="text-xs">Für Firma</Label>
              {auftragId === "none" ? (
                <Select value={String(firmaNr)} onValueChange={(v) => setFirmaNr(Number(v) === 2 ? 2 : 1)}>
                  <SelectTrigger data-testid="select-beleg-firma"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">{firmen.firma1Name}</SelectItem>
                    <SelectItem value="2">{firmen.firma2Name}</SelectItem>
                  </SelectContent>
                </Select>
              ) : (
                <p className="text-xs text-muted-foreground pt-2">Folgt automatisch der Firma des Auftrags.</p>
              )}
            </div>
          )}
          <div>
            <Label className="text-xs">Beschreibung</Label>
            <Input value={beschreibung} onChange={(e) => setBeschreibung(e.target.value)} placeholder="z.B. Schrauben im Baumarkt" />
          </div>
          <div className="sm:col-span-2">
            <Label className="text-xs">Beleg (Foto oder PDF, optional)</Label>
            <Input
              ref={belegInput}
              type="file"
              accept="image/*,application/pdf"
              onChange={(e) => setBeleg(e.target.files?.[0] || null)}
              data-testid="spesen-beleg"
            />
          </div>
        </div>
        <Button
          onClick={() => addMutation.mutate()}
          disabled={!mitarbeiterName || !betrag || !datum || addMutation.isPending}
          className="w-full text-white"
          style={{ background: "#e8620a" }}
          data-testid="spesen-speichern"
        >
          <Plus className="w-4 h-4 mr-2" /> Spesen erfassen
        </Button>
      </Card>

      <div className="flex gap-2 flex-wrap items-center">
        {(["offen", "ausbezahlt", "alle"] as const).map((s) => (
          <button
            key={s}
            onClick={() => setFilterStatus(s)}
            className={cn(
              "px-3 py-1 rounded-full text-xs font-medium border transition-colors",
              filterStatus === s ? "bg-[#1a3a6b] text-white border-[#1a3a6b]" : "text-muted-foreground border-border hover:border-[#1a3a6b]",
            )}
          >
            {s === "offen" ? "Offen" : s === "ausbezahlt" ? "Ausbezahlt" : "Alle"}
          </button>
        ))}
        {alleNamen.length > 1 && (
          <select
            value={filterMitarbeiter}
            onChange={(e) => setFilterMitarbeiter(e.target.value)}
            className="ml-auto border border-input rounded-md px-2 py-1 text-xs bg-background"
            aria-label="Nach Mitarbeiter filtern"
          >
            <option value="alle">Alle Mitarbeiter</option>
            {alleNamen.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        )}
      </div>

      <Card className="p-5 space-y-3">
        <p className="text-sm font-semibold">Spesen ({gefiltert.length})</p>
        {isLoading ? (
          <div className="space-y-2">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-16 w-full" />)}</div>
        ) : gefiltert.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">Keine Spesen in dieser Ansicht.</p>
        ) : (
          <div className="space-y-2">
            {gefiltert.map((s) => {
              const bezahlt = !!s.ausbezahlt_am;
              const auftragTitel = getAuftragTitel(s.auftrag_id);
              return (
                <div key={s.id} className="rounded-lg border p-3 flex flex-wrap items-start gap-3">
                  <button
                    onClick={() => toggleMutation.mutate({ id: s.id, ausbezahlt: !bezahlt })}
                    className={cn("p-1 rounded", bezahlt ? "text-green-600 hover:bg-green-50" : "text-muted-foreground hover:bg-muted")}
                    title={bezahlt ? "Haken entfernen" : "Als ausbezahlt abhaken"}
                    aria-label={bezahlt ? "Haken entfernen" : "Als ausbezahlt abhaken"}
                    data-testid={`spesen-haken-${s.id}`}
                  >
                    {bezahlt ? <CheckCircle2 className="h-6 w-6" /> : <Circle className="h-6 w-6" />}
                  </button>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold">{s.mitarbeiter}</span>
                      <Badge variant="outline">{s.kategorie}</Badge>
                      {firmen.hatZweiteFirma && (
                        <Badge variant="outline" className={cn("text-[10px]", Number(s.firma_nr) === 2 ? "border-orange-400 text-orange-700" : "text-muted-foreground")}>{firmen.name(s.firma_nr)}</Badge>
                      )}
                      <span className="text-sm font-bold" style={{ color: "#e8620a" }}>{formatCHF(Number(s.betrag))}</span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      inkl. {Number(s.mwst_satz ?? 0) > 0 ? `${Number(s.mwst_satz)} % MWST` : "keine MWST"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Auslage vom {formatDate(s.datum)}
                      {bezahlt && ` · ausbezahlt am ${formatDate(s.ausbezahlt_am as string)}`}
                    </p>
                    {auftragTitel && <p className="text-xs text-blue-600 font-medium">{auftragTitel}</p>}
                    {s.beschreibung && <p className="text-xs text-muted-foreground">{s.beschreibung}</p>}
                    <div className="flex items-center gap-3 pt-1">
                      {s.hat_beleg ? (
                        <>
                          <button onClick={() => belegAnsehen(s.id)} className="text-xs text-blue-600 hover:underline inline-flex items-center gap-1" data-testid={`spesen-beleg-ansehen-${s.id}`}>
                            <FileText className="h-3 w-3" /> Beleg ansehen
                          </button>
                          <button
                            onClick={async () => { if (await confirm({ title: "Beleg entfernen?", description: "Der gespeicherte Beleg wird gelöscht." })) belegEntfernen.mutate(s.id); }}
                            className="text-xs text-muted-foreground hover:text-red-600 hover:underline"
                          >
                            Beleg entfernen
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={() => { nachtragenId.current = s.id; nachtragenInput.current?.click(); }}
                          className="text-xs text-muted-foreground hover:text-blue-600 hover:underline inline-flex items-center gap-1"
                        >
                          <Paperclip className="h-3 w-3" /> Beleg anhängen
                        </button>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={async () => {
                      if (await confirm({ title: "Spesen löschen?", description: `${s.mitarbeiter}, ${formatCHF(Number(s.betrag))} wird dauerhaft gelöscht.` })) delMutation.mutate(s.id);
                    }}
                    disabled={bezahlt}
                    className="p-1.5 rounded hover:bg-red-50 text-muted-foreground hover:text-red-600 transition-colors disabled:opacity-30 disabled:hover:bg-transparent"
                    title={bezahlt ? "Zuerst den Haken entfernen" : "Löschen"}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </Card>
      <input
        ref={nachtragenInput}
        type="file"
        accept="image/*,application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) belegNachtragen(f);
        }}
      />
      <ConfirmDialog />
    </div>
  );
}
