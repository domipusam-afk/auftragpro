import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Clock, LogIn, LogOut, Plus, Trash2, Timer, Users, Briefcase, MapPin, Cpu, CalendarOff
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { LEISTUNGSARTEN, leistungsartLabel, ABWESENHEIT_ARTEN, abwesenheitLabel, ferienGuthaben, parseFeiertage } from "@shared/arbeitszeit";
import type { Auftrag } from "@shared/schema";
import { STATUS_LABEL } from "@shared/schema";
import { STATUS_BADGE } from "@/lib/format";
import ZeitTageListe from "@/components/ZeitTageListe";

const OPEN_STATUSES = ["anfrage", "angebot", "bestaetigt", "in_arbeit", "qualitaet", "rechnung"];

// Ort-Optionen
const ORT_OPTIONS = ["Avor", "Werkstatt", "Montage", "Fremdmontage"] as const;
type OrtType = typeof ORT_OPTIONS[number];
const MASCHINEN_OPTIONS = ["Kleine Maschinen", "Mittlere Maschinen", "Grosse Maschinen"] as const;

interface Zeiteintrag {
  id: string;
  auftrag_id: string | null;
  mitarbeiter_id: string;
  mitarbeiter: string;
  beschreibung: string;
  datum: string;
  start_zeit: string;
  end_zeit: string | null;
  dauer_minuten: number;
  ort?: string | null;
  maschinenpark?: string | null;
  leistungsart?: string | null;
}

interface Mitarbeiter {
  id: string;
  vorname: string;
  nachname: string;
  position: string;
  stundensatz: number;
}

interface Stundensatz {
  id: string;
  ort: string;
  maschinenpark: string | null;
  satz: number;
  grundsatz: number | null;
  bezeichnung: string | null;
}

function formatDauer(min: number) {
  if (!min) return "0min";
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h}h ${m}min` : `${m}min`;
}

// Stundensatz-Logik v38:
// - Avor / Montage: fixer Ort-Satz aus stundensaetze (kein Personen-Satz)
// - Werkstatt + Maschine: Grundsatz (stundensaetze.grundsatz) + Maschinen-Zuschlag (stundensaetze.satz)
// - Werkstatt ohne Maschine: nur Grundsatz aus stundensaetze (Werkstatt-Satz ohne Maschine)
function getWerkstattGrundsatz(saetze: Stundensatz[], maschine: string | null | undefined): number {
  // Grundsatz ist auf allen Werkstatt-Maschinen-Einträgen hinterlegt (gleich für alle)
  // Nimm den ersten Werkstatt-Eintrag mit passendem maschinenpark, oder den ersten Werkstatt-Eintrag überhaupt
  if (maschine) {
    const match = saetze.find((s) => s.ort === "Werkstatt" && s.maschinenpark === maschine);
    if (match && match.grundsatz != null) return Number(match.grundsatz);
  }
  // Fallback: erster Werkstatt-Eintrag mit grundsatz
  const anyWerkstatt = saetze.find((s) => s.ort === "Werkstatt" && s.grundsatz != null);
  return anyWerkstatt ? Number(anyWerkstatt.grundsatz) : 0;
}

function getMaschinenZuschlag(saetze: Stundensatz[], maschine: string | null | undefined): number {
  if (!maschine) return 0;
  const match = saetze.find((s) => s.ort === "Werkstatt" && s.maschinenpark === maschine);
  return match ? Number(match.satz) : 0;
}

function getOrtFixSatz(saetze: Stundensatz[], ort: string | null | undefined): number {
  if (!ort || ort === "Werkstatt") return 0;
  const match = saetze.find((s) => s.ort === ort && !s.maschinenpark);
  return match ? Number(match.satz) : 0;
}

// Satz-Label für Anzeige (z.B. "CHF 80/h + CHF 20/h (Maschine) = CHF 100/h")
function getSatzLabel(
  saetze: Stundensatz[],
  maName: string,
  mitarbeiterListe: Mitarbeiter[],
  ort: string | null | undefined,
  maschine: string | null | undefined
): string {
  if (!ort) return "";
  if (ort === "Werkstatt") {
    const gs = getWerkstattGrundsatz(saetze, maschine);
    const mz = getMaschinenZuschlag(saetze, maschine);
    if (mz > 0) return `CHF ${gs}/h + CHF ${mz}/h (Maschine) = CHF ${gs + mz}/h`;
    return gs > 0 ? `CHF ${gs}/h` : "";
  }
  const fix = getOrtFixSatz(saetze, ort);
  return fix > 0 ? `CHF ${fix}/h` : "";
}

// Hilfsfunktion: Ort-Label mit Maschine
function ortLabel(ort?: string | null, maschine?: string | null): string {
  if (!ort) return "—";
  if (ort === "Werkstatt" && maschine) return `Werkstatt · ${maschine}`;
  return ort;
}

// Heutiges Datum in Schweizer Zeit (YYYY-MM-DD), nicht UTC
function heuteCH(): string {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });
}

// Aus Fehlern des Servers die verständliche Meldung holen
function fehlerText(err: any): string {
  const m = String(err?.message || "");
  return m.replace(/^\d{3}:\s*/, "") || "Unbekannter Fehler";
}

// Hilfsfunktion: Stempelzeit korrekt als lokale Zeit parsen (kein UTC-Bug)
function parseStempelStart(datum: string, start_zeit: string): Date {
  const timeStr = start_zeit.split(":").length === 3 ? start_zeit : `${start_zeit}:00`;
  return new Date(`${datum}T${timeStr}`);
}

// ─── Leistungsart-Auswahl ─────────────────────────────────────────────────────
function LeistungsartSelect({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
  return (
    <div>
      <Label className="text-xs flex items-center gap-1">Leistungsart <span className="text-red-600">*</span></Label>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger className="mt-1" data-testid="select-leistungsart">
          <SelectValue placeholder="Auswählen…" />
        </SelectTrigger>
        <SelectContent>
          {LEISTUNGSARTEN.map((l) => (
            <SelectItem key={l.code} value={l.code}>{l.code}. {l.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

// Hinweis, wenn der Mitarbeiter an diesem Tag Ferien/frei/krank/Militär eingetragen hat
function AbwesenheitHinweis({ mitarbeiterName, datum }: { mitarbeiterName: string; datum: string }) {
  const { data } = useQuery<any | null>({
    queryKey: ["/api/abwesenheiten/pruefen", mitarbeiterName, datum],
    queryFn: () =>
      apiRequest("GET", `/api/abwesenheiten/pruefen?mitarbeiter=${encodeURIComponent(mitarbeiterName)}&datum=${encodeURIComponent(datum)}`).then((r) => r.json()),
    enabled: !!mitarbeiterName && !!datum,
  });
  if (!data) return null;
  return (
    <div className="rounded-md border border-amber-300 bg-amber-50 text-amber-900 px-3 py-2 text-xs" data-testid="hinweis-abwesenheit">
      Achtung: {mitarbeiterName} hat am {datum} „{abwesenheitLabel(data.art)}“ eingetragen ({data.von} bis {data.bis}). Du kannst trotzdem Zeit buchen.
    </div>
  );
}

// ─── Ort/Maschinenpark Auswahl-Widget ─────────────────────────────────────────
function OrtSelect({
  ort, setOrt, maschine, setMaschine, disabled
}: {
  ort: string; setOrt: (v: string) => void;
  maschine: string; setMaschine: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-2">
      <div>
        <Label className="text-xs flex items-center gap-1">
          <MapPin className="h-3 w-3" />Wo
        </Label>
        <Select value={ort} onValueChange={(v) => { setOrt(v); setMaschine(""); }} disabled={disabled}>
          <SelectTrigger className="mt-1">
            <SelectValue placeholder="Ort auswählen…" />
          </SelectTrigger>
          <SelectContent>
            {ORT_OPTIONS.map((o) => (
              <SelectItem key={o} value={o}>{o}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {ort === "Werkstatt" && (
        <div>
          <Label className="text-xs flex items-center gap-1">
            <Cpu className="h-3 w-3" />Maschinenpark
          </Label>
          <Select value={maschine} onValueChange={setMaschine} disabled={disabled}>
            <SelectTrigger className="mt-1">
              <SelectValue placeholder="Maschinen auswählen…" />
            </SelectTrigger>
            <SelectContent>
              {MASCHINEN_OPTIONS.map((m) => (
                <SelectItem key={m} value={m}>{m}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </div>
  );
}

// ─── Stempeluhr-Widget ────────────────────────────────────────────────────────
function StempeluhrWidget({ mitarbeiter, auftraege, stundensaetze }: { mitarbeiter: Mitarbeiter[], auftraege: Auftrag[], stundensaetze: Stundensatz[] }) {
  const { toast } = useToast();
  const [selectedMaId, setSelectedMaId] = useState<string>("");
  const [selectedAuftragId, setSelectedAuftragId] = useState<string>("none");
  const [freierText, setFreierText] = useState<string>("");
  const [ort, setOrt] = useState<string>("");
  const [maschine, setMaschine] = useState<string>("");
  const [leistungsart, setLeistungsart] = useState<string>("100");
  const [elapsed, setElapsed] = useState<string>("00:00:00");

  const selectedMa = mitarbeiter.find((m) => m.id === selectedMaId);
  const maName = selectedMa ? `${selectedMa.vorname} ${selectedMa.nachname}` : "";

  // Aktiver Stempel laden
  const { data: aktiverStempel, refetch: refetchStempel } = useQuery<Zeiteintrag | null>({
    queryKey: ["/api/stempel/aktiv", maName],
    queryFn: () =>
      maName
        ? apiRequest("GET", `/api/stempel/aktiv?mitarbeiter_name=${encodeURIComponent(maName)}`).then((r) => r.json())
        : Promise.resolve(null),
    enabled: !!maName,
    refetchInterval: 60000,
  });

  // Heutige Stempelungen des gewählten Mitarbeiters (Blöcke, z.B. Morgen und Nachmittag)
  const { data: alleHeute = [] } = useQuery<Zeiteintrag[]>({
    queryKey: ["/api/zeiteintraege"],
    queryFn: () => apiRequest("GET", "/api/zeiteintraege").then((r) => r.json()),
    enabled: !!maName,
  });
  const heutigeBloecke = maName
    ? alleHeute
        .filter((e) => e.mitarbeiter === maName && e.datum === heuteCH())
        .sort((a, b) => (a.start_zeit || "").localeCompare(b.start_zeit || ""))
    : [];

  const einMutation = useMutation({
    mutationFn: () => {
      const beschreibung = selectedAuftragId === "free"
        ? (freierText.trim() || "Freie Tätigkeit")
        : "Tagesarbeitszeit";
      return apiRequest("POST", "/api/stempel/ein", {
        mitarbeiter_name: maName,
        auftrag_id: (selectedAuftragId !== "none" && selectedAuftragId !== "free")
          ? selectedAuftragId
          : null,
        beschreibung,
        ort: ort || null,
        maschinenpark: (ort === "Werkstatt" && maschine) ? maschine : null,
        leistungsart,
      });
    },
    onSuccess: () => {
      refetchStempel();
      queryClient.invalidateQueries({ queryKey: ["/api/zeiteintraege"] });
      if (selectedAuftragId && selectedAuftragId !== "none" && selectedAuftragId !== "free") {
        queryClient.invalidateQueries({ queryKey: ["/api/auftraege", selectedAuftragId, "zeit"] });
      }
      toast({ title: "Eingestempelt ✓", description: `${maName} — ${new Date().toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit", second: "2-digit" })} Uhr` });
    },
    onError: (err: any) => { refetchStempel(); toast({ title: "Einstempeln nicht möglich", description: fehlerText(err), variant: "destructive" }); },
  });

  const ausMutation = useMutation({
    mutationFn: () =>
      apiRequest("POST", "/api/stempel/aus", { eintrag_id: aktiverStempel!.id }),
    onSuccess: () => {
      refetchStempel();
      queryClient.invalidateQueries({ queryKey: ["/api/zeiteintraege"] });
      queryClient.invalidateQueries({ queryKey: ["/api/zeiteintraege/monatsauswertung"] });
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege"] });
      toast({ title: "Ausgestempelt ✓", description: "Arbeitszeit wurde gespeichert." });
    },
    onError: (err: any) => { refetchStempel(); toast({ title: "Ausstempeln nicht möglich", description: fehlerText(err), variant: "destructive" }); },
  });

  // Timer: korrekte lokale Zeitberechnung
  useEffect(() => {
    if (!aktiverStempel?.start_zeit || aktiverStempel.end_zeit) {
      setElapsed("00:00:00");
      return;
    }
    const startDate = parseStempelStart(aktiverStempel.datum, aktiverStempel.start_zeit);
    const tick = () => {
      const diff = Date.now() - startDate.getTime();
      if (diff < 0) { setElapsed("00:00:00"); return; }
      const hh = Math.floor(diff / 3600000);
      const mm = Math.floor((diff % 3600000) / 60000);
      const ss = Math.floor((diff % 60000) / 1000);
      setElapsed(
        `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`
      );
    };
    tick();
    const iv = setInterval(tick, 1000);
    return () => clearInterval(iv);
  }, [aktiverStempel]);

  const eingestempelt = !!aktiverStempel && !aktiverStempel.end_zeit;
  const gekoppelterAuftrag = eingestempelt && aktiverStempel?.auftrag_id
    ? auftraege.find((a) => a.id === aktiverStempel.auftrag_id)
    : null;

  // Validierung: Ort muss gewählt sein, bei Werkstatt auch Maschine
  const canEinstempeln = !!selectedMaId && !!ort && (ort !== "Werkstatt" || !!maschine);

  return (
    <Card className="p-5 space-y-4">
      {/* Header mit Timer */}
      <div className="flex items-center gap-2">
        <Clock className="h-5 w-5 shrink-0" style={{ color: "hsl(var(--primary))" }} />
        <h2 className="font-semibold text-base" style={{ fontFamily: "var(--font-display)" }}>
          Stempeluhr
        </h2>
        {eingestempelt && (
          <span className="ml-auto text-2xl font-mono font-bold tabular-nums" style={{ color: "hsl(var(--primary))" }}>
            {elapsed}
          </span>
        )}
      </div>

      {/* 1. Mitarbeiter */}
      <div>
        <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">1. Mitarbeiter</Label>
        <Select value={selectedMaId} onValueChange={(v) => setSelectedMaId(v)} disabled={eingestempelt}>
          <SelectTrigger className="mt-1">
            <SelectValue placeholder="Mitarbeiter auswählen…" />
          </SelectTrigger>
          <SelectContent>
            {mitarbeiter.filter((m) => m.id).map((m) => (
              <SelectItem key={m.id} value={m.id}>
                {m.vorname} {m.nachname}
                {m.position && <span className="text-muted-foreground text-xs ml-1">· {m.position}</span>}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* 2. Auftrag */}
      {!eingestempelt && selectedMaId && (
        <div className="space-y-2">
          <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">2. Auftrag</Label>
          <Select value={selectedAuftragId} onValueChange={setSelectedAuftragId}>
            <SelectTrigger>
              <SelectValue placeholder="Allgemeine Arbeitszeit" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">— Allgemeine Arbeitszeit —</SelectItem>
              <SelectItem value="free">✏ Freie Tätigkeit eingeben…</SelectItem>
              {auftraege
                .filter((a) => OPEN_STATUSES.includes(a.status))
                .map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    <span className="font-mono text-xs text-muted-foreground mr-1">{a.nr}</span>
                    {a.titel}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          {selectedAuftragId === "free" && (
            <input
              type="text"
              value={freierText}
              onChange={(e) => setFreierText(e.target.value)}
              placeholder="z.B. Aufräumarbeiten, Fahrt, Besprechung…"
              className="w-full mt-1 px-3 py-2 text-sm rounded-md border bg-background focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
          )}
        </div>
      )}

      {/* Leistungsart + Abwesenheits-Hinweis */}
      {!eingestempelt && selectedMaId && (
        <div className="space-y-2">
          <LeistungsartSelect value={leistungsart} onChange={setLeistungsart} />
          <AbwesenheitHinweis mitarbeiterName={maName} datum={heuteCH()} />
        </div>
      )}

      {/* 3. Wo + 4. Maschinenpark */}
      {!eingestempelt && selectedMaId && (
        <div>
          <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 block">
            3. Ort &amp; 4. Maschinenpark
          </Label>
          <OrtSelect
            ort={ort} setOrt={setOrt}
            maschine={maschine} setMaschine={setMaschine}
            disabled={eingestempelt}
          />
          {/* Satz-Vorschau */}
          {ort && (ort !== "Werkstatt" || maschine) && (() => {
            const label = getSatzLabel(stundensaetze, maName, mitarbeiter, ort, maschine);
            return label ? (
              <div className="mt-2 flex items-center gap-2 text-xs rounded-md bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 px-3 py-2">
                <span className="text-blue-600 dark:text-blue-400 font-mono font-semibold">{label}</span>
                <span className="text-blue-500 dark:text-blue-500">— wird verrechnet</span>
              </div>
            ) : null;
          })()}
        </div>
      )}

      {/* Status-Anzeige wenn eingestempelt */}
      {eingestempelt && aktiverStempel && (
        <div className="rounded-lg border bg-green-50 dark:bg-green-950/30 border-green-200 dark:border-green-800 p-3 space-y-1">
          <div className="flex items-center gap-2">
            <span className="inline-block w-2 h-2 rounded-full bg-green-500 animate-pulse" />
            <p className="font-semibold text-green-700 dark:text-green-300 text-sm">
              {maName} — aktiv seit {aktiverStempel.start_zeit.split(":").slice(0, 2).join(":")} Uhr
            </p>
          </div>
          {gekoppelterAuftrag && (
            <p className="text-xs text-green-600 dark:text-green-400 ml-4">
              Auftrag: {gekoppelterAuftrag.nr} — {gekoppelterAuftrag.titel}
            </p>
          )}
          {aktiverStempel.leistungsart && aktiverStempel.leistungsart !== "100" && (
            <p className="text-xs text-muted-foreground">{leistungsartLabel(aktiverStempel.leistungsart)}</p>
          )}
          {aktiverStempel.ort && (
            <p className="text-xs text-green-600 dark:text-green-400 ml-4">
              <MapPin className="h-3 w-3 inline mr-1" />
              {ortLabel(aktiverStempel.ort, aktiverStempel.maschinenpark)}
            </p>
          )}
          {!aktiverStempel.auftrag_id && aktiverStempel.beschreibung && aktiverStempel.beschreibung !== "Tagesarbeitszeit" && (
            <p className="text-xs text-green-600 dark:text-green-400 ml-4">
              Tätigkeit: {aktiverStempel.beschreibung}
            </p>
          )}
        </div>
      )}

      {/* Buttons */}
      {selectedMaId && (
        <div className="flex gap-2">
          {!eingestempelt ? (
            <Button
              className="flex-1 text-white font-semibold"
              style={{ background: "hsl(var(--primary))" }}
              onClick={() => einMutation.mutate()}
              disabled={!canEinstempeln || einMutation.isPending}
              data-testid="button-einstempeln"
              title={!ort ? "Bitte zuerst Ort auswählen" : (ort === "Werkstatt" && !maschine) ? "Bitte Maschinenpark auswählen" : ""}
            >
              <LogIn className="h-4 w-4 mr-2" />
              Einstempeln
            </Button>
          ) : (
            <Button
              className="flex-1 text-white font-semibold"
              style={{ background: "#c0392b" }}
              onClick={() => ausMutation.mutate()}
              disabled={ausMutation.isPending}
              data-testid="button-ausstempeln"
            >
              <LogOut className="h-4 w-4 mr-2" />
              Ausstempeln
            </Button>
          )}
        </div>
      )}
      {selectedMaId && !eingestempelt && !canEinstempeln && (
        <p className="text-xs text-amber-600 text-center">
          {!ort ? "⚠ Bitte Ort auswählen" : "⚠ Bitte Maschinenpark auswählen"}
        </p>
      )}

      {/* Heute: alle Blöcke des Tages */}
      {selectedMaId && heutigeBloecke.length > 0 && (
        <div className="border-t pt-3" data-testid="stempel-heute">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Heute</p>
          <div className="space-y-1.5">
            {heutigeBloecke.map((e) => {
              const laeuft = !e.end_zeit;
              const auftrag = e.auftrag_id ? auftraege.find((a) => a.id === e.auftrag_id) : null;
              const von = (e.start_zeit || "").slice(0, 5);
              const bis = e.end_zeit ? e.end_zeit.slice(0, 5) : "läuft";
              return (
                <div key={e.id}
                  className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm ${laeuft ? "bg-green-50 border-green-200 dark:bg-green-950/30 dark:border-green-800" : "bg-muted/30"}`}>
                  <div className="min-w-0">
                    <div className="font-mono font-semibold tabular-nums">
                      {von} – {bis}{e.end_zeit ? " Uhr" : ""}
                    </div>
                    <div className="text-xs text-muted-foreground truncate">
                      {auftrag ? `${auftrag.nr} ${auftrag.titel}` : (e.beschreibung && e.beschreibung !== "Tagesarbeitszeit" ? e.beschreibung : "Allgemeine Arbeitszeit")}
                      {e.ort ? ` · ${ortLabel(e.ort, e.maschinenpark)}` : ""}
                    </div>
                  </div>
                  <div className="text-right font-semibold whitespace-nowrap">
                    {laeuft ? <span className="text-green-700 dark:text-green-300">{elapsed.slice(0, 5)}</span> : formatDauer(e.dauer_minuten || 0)}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex justify-between text-sm font-bold mt-2 px-1">
            <span>Total heute</span>
            <span>{formatDauer(heutigeBloecke.reduce((sum, e) => sum + (e.end_zeit ? (e.dauer_minuten || 0) : 0), 0))}{heutigeBloecke.some((e) => !e.end_zeit) ? " + läuft" : ""}</span>
          </div>
        </div>
      )}
    </Card>
  );
}

// ─── Manuelle Zeiterfassung ───────────────────────────────────────────────────
function ManuelleErfassung({ auftraege, mitarbeiter }: { auftraege: Auftrag[], mitarbeiter: Mitarbeiter[] }) {
  const { toast } = useToast();
  const [selectedAuftragId, setSelectedAuftragId] = useState<string>("");
  const [selectedMaId, setSelectedMaId] = useState<string>("");
  const [beschreibung, setBeschreibung] = useState("");
  const [datum, setDatum] = useState(heuteCH());
  // Ein Tag kann mehrere Zeitblöcke haben (z.B. Vormittag, Nachmittag, Abend)
  const [bloecke, setBloecke] = useState<{ start: string; end: string }[]>([{ start: "", end: "" }]);
  const [ort, setOrt] = useState<string>("");
  const [maschine, setMaschine] = useState<string>("");
  const [leistungsart, setLeistungsart] = useState<string>("100");

  const zuMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  const blockMin = (b: { start: string; end: string }) => (b.start && b.end ? zuMin(b.end) - zuMin(b.start) : 0);
  const setBlock = (i: number, feld: "start" | "end", wert: string) =>
    setBloecke((alt) => alt.map((b, j) => (j === i ? { ...b, [feld]: wert } : b)));
  const blockFehler = (() => {
    for (let i = 0; i < bloecke.length; i++) {
      const b = bloecke[i];
      const nr = bloecke.length > 1 ? `Block ${i + 1}: ` : "";
      if (!b.start) return `${nr}Bitte Startzeit eingeben`;
      if (!b.end) return `${nr}Bitte Endzeit eingeben`;
      if (blockMin(b) <= 0) return `${nr}Die Endzeit muss nach der Startzeit liegen`;
    }
    const sortiert = [...bloecke].sort((a, b) => zuMin(a.start) - zuMin(b.start));
    for (let i = 1; i < sortiert.length; i++) {
      if (zuMin(sortiert[i].start) < zuMin(sortiert[i - 1].end)) return "Zwei Blöcke überschneiden sich";
    }
    return "";
  })();
  const gesamtMin = bloecke.reduce((s, b) => s + Math.max(0, blockMin(b)), 0);
  const dauerVorschau = !blockFehler && gesamtMin > 0 ? formatDauer(gesamtMin) : "";

  const selectedMa = mitarbeiter.find((m) => m.id === selectedMaId);
  const maName = selectedMa ? `${selectedMa.vorname} ${selectedMa.nachname}` : "";

  const addMutation = useMutation({
    mutationFn: async () => {
      // Blöcke nacheinander speichern. Bei einem Fehler bleiben nur die nicht gespeicherten Blöcke im Formular,
      // damit nichts doppelt gebucht wird.
      const reihenfolge = [...bloecke].sort((a, b) => zuMin(a.start) - zuMin(b.start));
      let gespeichert = 0;
      for (const b of reihenfolge) {
        const payload = {
          mitarbeiter: maName,
          beschreibung,
          datum,
          start_zeit: b.start,
          end_zeit: b.end,
          ort: ort || null,
          maschinenpark: (ort === "Werkstatt" && maschine) ? maschine : null,
          leistungsart,
        };
        try {
          if (selectedAuftragId && selectedAuftragId !== "none") {
            await apiRequest("POST", `/api/auftraege/${selectedAuftragId}/zeit`, payload);
          } else {
            await apiRequest("POST", "/api/zeiteintraege", payload);
          }
          gespeichert++;
        } catch (err: any) {
          setBloecke(reihenfolge.slice(gespeichert));
          const vorher = gespeichert > 0 ? `${gespeichert} Block/Blöcke sind gespeichert, der Rest nicht. ` : "";
          throw new Error(vorher + fehlerText(err));
        }
      }
      return gespeichert;
    },
    onSuccess: (anzahl: number) => {
      setBloecke([{ start: "", end: "" }]); setBeschreibung(""); setOrt(""); setMaschine(""); setLeistungsart("100");
      toast({ title: "Zeit gespeichert ✓", description: `${maName} · ${datum} · ${anzahl} Block/Blöcke, zusammen ${dauerVorschau}. Siehe Liste unten.` });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege", selectedAuftragId, "zeit"] });
      queryClient.invalidateQueries({ queryKey: ["/api/zeiteintraege"] });
      queryClient.invalidateQueries({ queryKey: ["/api/zeiteintraege/monatsauswertung"] });
    },
    onError: (err: any) => toast({ title: "Nicht vollständig gespeichert", description: fehlerText(err), variant: "destructive" }),
  });

  const { data: eintraege = [] } = useQuery<Zeiteintrag[]>({
    queryKey: ["/api/auftraege", selectedAuftragId, "zeit"],
    queryFn: () =>
      apiRequest("GET", `/api/auftraege/${selectedAuftragId}/zeit`).then((r) => r.json()),
    enabled: !!selectedAuftragId && selectedAuftragId !== "none",
  });

  const delMutation = useMutation({
    mutationFn: (zid: string) =>
      apiRequest("DELETE", `/api/auftraege/${selectedAuftragId}/zeit/${zid}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege", selectedAuftragId, "zeit"] });
      queryClient.invalidateQueries({ queryKey: ["/api/zeiteintraege"] });
      queryClient.invalidateQueries({ queryKey: ["/api/zeiteintraege/monatsauswertung"] });
    },
    onError: (err: any) => toast({ title: "Nicht gelöscht", description: fehlerText(err), variant: "destructive" }),
  });

  // Zuletzt erfasste Zeiten (alle Mitarbeiter, neueste zuerst) – damit man sofort sieht, wohin die Buchung ging
  const { data: alleEintraege = [] } = useQuery<Zeiteintrag[]>({
    queryKey: ["/api/zeiteintraege"],
    queryFn: () => apiRequest("GET", "/api/zeiteintraege").then((r) => r.json()),
  });
  const letzte = alleEintraege.filter((e) => e.end_zeit);
  const auftragLabel = (id?: string | null) => {
    const a = id ? auftraege.find((x) => x.id === id) : null;
    return a ? `${a.nr} ${a.titel}` : "";
  };
  const delLetzte = useMutation({
    mutationFn: (zid: string) => apiRequest("DELETE", `/api/auftraege/x/zeit/${zid}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/zeiteintraege"] });
      queryClient.invalidateQueries({ queryKey: ["/api/zeiteintraege/monatsauswertung"] });
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege", selectedAuftragId, "zeit"] });
    },
    onError: (err: any) => toast({ title: "Nicht gelöscht", description: fehlerText(err), variant: "destructive" }),
  });

  const totalMin = eintraege.reduce((s, e) => s + (e.dauer_minuten || 0), 0);
  const canSave = !!selectedMaId && !blockFehler && !!dauerVorschau && !!ort && (ort !== "Werkstatt" || !!maschine);

  return (
    <div className="space-y-4">
      <Card className="p-5 space-y-4">
        <p className="text-sm font-semibold">Zeit manuell buchen</p>

        {/* 1. Mitarbeiter + 2. Auftrag */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">1. Mitarbeiter</Label>
            <Select value={selectedMaId} onValueChange={setSelectedMaId}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="Auswählen…" /></SelectTrigger>
              <SelectContent>
                {mitarbeiter.map((m) => (
                  <SelectItem key={m.id} value={m.id}>{m.vorname} {m.nachname}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">2. Auftrag <span className="normal-case font-normal">(optional)</span></Label>
            <Select value={selectedAuftragId} onValueChange={setSelectedAuftragId}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="— Freie Tätigkeit —" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">— Freie Tätigkeit —</SelectItem>
                {auftraege.filter((a) => OPEN_STATUSES.includes(a.status)).map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    <span className="font-mono text-xs text-muted-foreground mr-1">{a.nr}</span>{a.titel}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Leistungsart + Abwesenheits-Hinweis */}
        <div className="space-y-2">
          <LeistungsartSelect value={leistungsart} onChange={setLeistungsart} />
          <AbwesenheitHinweis mitarbeiterName={maName} datum={datum} />
        </div>

        {/* 3. Ort + 4. Maschinenpark */}
        <div>
          <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 block">3. Ort &amp; 4. Maschinenpark</Label>
          <OrtSelect ort={ort} setOrt={setOrt} maschine={maschine} setMaschine={setMaschine} />
        </div>

        {/* Datum + Beschreibung */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label className="text-xs">Datum</Label>
            <Input type="date" value={datum} onChange={(e) => setDatum(e.target.value)} className="mt-1" />
          </div>
          <div>
            <Label className="text-xs">Beschreibung</Label>
            <Input value={beschreibung} onChange={(e) => setBeschreibung(e.target.value)} placeholder="Was wurde gemacht?" className="mt-1" />
          </div>
        </div>

        {/* Zeitblöcke: mehrere Blöcke pro Tag möglich */}
        <div className="space-y-2">
          <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Zeiten dieses Tages</Label>
          {bloecke.map((b, i) => {
            const m = blockMin(b);
            return (
              <div key={i} className="grid grid-cols-[1fr_1fr_auto_auto] gap-2 items-end">
                <div>
                  <Label className="text-xs">{bloecke.length > 1 ? `Start (Block ${i + 1})` : "Start"}</Label>
                  <Input type="time" value={b.start} onChange={(e) => setBlock(i, "start", e.target.value)} className="mt-1" />
                </div>
                <div>
                  <Label className="text-xs">Ende</Label>
                  <Input type="time" value={b.end} onChange={(e) => setBlock(i, "end", e.target.value)} className="mt-1" />
                </div>
                <div className="h-10 flex items-center px-3 rounded-md border bg-muted text-sm font-semibold min-w-[84px] justify-center">
                  {m > 0 ? formatDauer(m) : "—"}
                </div>
                {bloecke.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => setBloecke((alt) => alt.filter((_, j) => j !== i))}
                    className="h-10 w-8 flex items-center justify-center text-muted-foreground hover:text-destructive"
                    title="Block entfernen"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                ) : <span className="w-8" />}
              </div>
            );
          })}
          <div className="flex items-center justify-between gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setBloecke((alt) => [...alt, { start: "", end: "" }])}>
              <Plus className="w-4 h-4 mr-1" />Weiterer Block (z.B. Nachmittag)
            </Button>
            {bloecke.length > 1 && dauerVorschau && (
              <span className="text-sm font-bold" style={{ color: "hsl(var(--primary))" }}>Total {dauerVorschau}</span>
            )}
          </div>
        </div>

        <Button
          onClick={() => addMutation.mutate()}
          disabled={!canSave || addMutation.isPending}
          className="w-full text-white"
          style={{ background: "hsl(var(--primary))" }}
        >
          <Plus className="w-4 h-4 mr-2" />{bloecke.length > 1 ? `${bloecke.length} Zeitblöcke speichern` : "Zeit speichern"}
        </Button>
        {!canSave && (
          <p className="text-xs text-amber-600 text-center">
            {!selectedMaId ? "⚠ Bitte Mitarbeiter wählen"
              : blockFehler ? `⚠ ${blockFehler}`
              : !ort ? "⚠ Bitte Ort wählen"
              : "⚠ Bitte Maschinenpark wählen"}
          </p>
        )}
      </Card>

      {/* Zuletzt erfasste Zeiten */}
      <Card className="p-5 space-y-3">
        <p className="text-sm font-semibold">Zuletzt erfasst</p>
        {letzte.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">Noch keine Zeiteinträge.</p>
        ) : (
          <ZeitTageListe eintraege={letzte} ortLabel={ortLabel} onDelete={(id) => delLetzte.mutate(id)} auftragLabel={auftragLabel} maxTage={7} />
        )}
      </Card>

      {/* Einträge des gewählten Auftrags */}
      {selectedAuftragId && selectedAuftragId !== "none" && (
        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">Zeiten für diesen Auftrag</p>
            {totalMin > 0 && (
              <span className="text-sm font-bold" style={{ color: "hsl(var(--primary))" }}>
                <Timer className="h-4 w-4 inline mr-1" />Gesamt: {formatDauer(totalMin)}
              </span>
            )}
          </div>
          {eintraege.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">Noch keine Zeiteinträge.</p>
          ) : (
            <ZeitTageListe eintraege={eintraege} ortLabel={ortLabel} onDelete={(id) => delMutation.mutate(id)} modus="monate" />
          )}
        </Card>
      )}
    </div>
  );
}

// ─── Abwesenheiten (Ferien, Frei, Krank, Militär) ─────────────────────────────
function AbwesenheitenVerwaltung({ mitarbeiter }: { mitarbeiter: Mitarbeiter[] }) {
  const { toast } = useToast();
  const [maId, setMaId] = useState("");
  const [von, setVon] = useState(heuteCH());
  const [bis, setBis] = useState(heuteCH());
  const [art, setArt] = useState("ferien");
  const [notiz, setNotiz] = useState("");
  const ma = mitarbeiter.find((m) => m.id === maId);
  const maName = ma ? `${ma.vorname} ${ma.nachname}` : "";

  const { data: liste = [], isLoading } = useQuery<any[]>({
    queryKey: ["/api/abwesenheiten"],
    queryFn: () => apiRequest("GET", "/api/abwesenheiten").then((r) => r.json()),
  });

  const addMut = useMutation({
    mutationFn: () => apiRequest("POST", "/api/abwesenheiten", { mitarbeiter: maName, von, bis, art, notiz }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/abwesenheiten"] });
      queryClient.invalidateQueries({ queryKey: ["/api/abwesenheiten/pruefen"] });
      setNotiz("");
      toast({ title: "Gespeichert ✓", description: `${maName} · ${abwesenheitLabel(art)} · ${von} bis ${bis}` });
    },
    onError: (err: any) => toast({ title: "Nicht gespeichert", description: fehlerText(err), variant: "destructive" }),
  });

  const delMut = useMutation({
    mutationFn: (id: string) => apiRequest("DELETE", `/api/abwesenheiten/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/abwesenheiten"] });
      queryClient.invalidateQueries({ queryKey: ["/api/abwesenheiten/pruefen"] });
    },
  });

  const canSave = !!maId && !!von && !!bis && bis >= von;

  // Ferienguthaben pro Mitarbeiter (Anspruch aus Akte, sonst Standard aus den Einstellungen)
  const [guthabenJahr, setGuthabenJahr] = useState(new Date().getFullYear());
  const { data: einstellungenListe = [] } = useQuery<{ schluessel: string; wert: string }[]>({
    queryKey: ["/api/einstellungen"],
    queryFn: () => apiRequest("GET", "/api/einstellungen").then((r) => r.json()),
  });
  const einstellungen: Record<string, string> = Object.fromEntries(einstellungenListe.map((e) => [e.schluessel, e.wert]));
  const standardAnspruch = parseFloat(String(einstellungen.ferienanspruch || "")) || 20;
  const feiertageListe = parseFeiertage(einstellungen.feiertage);
  const guthabenZeilen = mitarbeiter.map((m) => {
    const name = `${m.vorname} ${m.nachname}`.trim();
    const anspruch = Number((m as any).ferien_tage) > 0 ? Number((m as any).ferien_tage) : standardAnspruch;
    const meine = liste.filter((a) => String(a.mitarbeiter).trim() === name);
    const g = ferienGuthaben(anspruch, guthabenJahr, (m as any).eintrittsdatum, meine, feiertageListe);
    return { name, ...g };
  });

  return (
    <div className="space-y-4">
      <Card className="p-5 space-y-4">
        <p className="text-sm font-semibold">Ferien / Frei eintragen</p>
        <p className="text-xs text-muted-foreground">
          Die Tage von Montag bis Freitag in diesem Zeitraum senken das Soll in der Lohnabrechnung und der Stundenauswertung. Feiertage zählen nicht doppelt.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label className="text-xs">Mitarbeiter</Label>
            <Select value={maId} onValueChange={setMaId}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="Auswählen…" /></SelectTrigger>
              <SelectContent>
                {mitarbeiter.map((m) => <SelectItem key={m.id} value={m.id}>{m.vorname} {m.nachname}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Art</Label>
            <Select value={art} onValueChange={setArt}>
              <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                {ABWESENHEIT_ARTEN.map((a) => <SelectItem key={a.art} value={a.art}>{a.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Von</Label>
            <Input type="date" value={von} onChange={(e) => { setVon(e.target.value); if (bis < e.target.value) setBis(e.target.value); }} className="mt-1" />
          </div>
          <div>
            <Label className="text-xs">Bis (inklusive)</Label>
            <Input type="date" value={bis} min={von} onChange={(e) => setBis(e.target.value)} className="mt-1" />
          </div>
        </div>
        <div>
          <Label className="text-xs">Notiz (optional)</Label>
          <Input value={notiz} onChange={(e) => setNotiz(e.target.value)} placeholder="z.B. Sommerferien" className="mt-1" />
        </div>
        <Button onClick={() => addMut.mutate()} disabled={!canSave || addMut.isPending} className="w-full text-white" style={{ background: "hsl(var(--primary))" }}>
          <Plus className="w-4 h-4 mr-2" />Speichern
        </Button>
        {!canSave && (
          <p className="text-xs text-amber-600 text-center">
            {!maId ? "⚠ Bitte Mitarbeiter wählen" : "⚠ Das Bis-Datum darf nicht vor dem Von-Datum liegen"}
          </p>
        )}
      </Card>

      <Card className="p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold">Ferienguthaben {guthabenJahr}</p>
          <Select value={String(guthabenJahr)} onValueChange={(v) => setGuthabenJahr(parseInt(v, 10))}>
            <SelectTrigger className="w-24 h-8"><SelectValue /></SelectTrigger>
            <SelectContent>
              {[guthabenJahr - 1, guthabenJahr, guthabenJahr + 1].filter((y, i, a) => a.indexOf(y) === i).map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          {guthabenZeilen.map((z) => (
            <div key={z.name} className="flex items-center justify-between gap-3 rounded-lg border bg-card p-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold">{z.name}</p>
                <p className="text-xs text-muted-foreground">
                  Anspruch {z.anspruch.toLocaleString("de-CH")} Tage{z.monate < 12 ? ` (${z.monate.toLocaleString("de-CH")}/12, Eintritt im Jahr)` : ""} · bezogen {z.bezogen.toLocaleString("de-CH")}
                </p>
              </div>
              <span className={`text-sm font-bold tabular-nums ${z.rest < 0 ? "text-red-600" : ""}`}>
                {z.rest.toLocaleString("de-CH")} Tage {z.rest < 0 ? "zu viel" : "übrig"}
              </span>
            </div>
          ))}
          {guthabenZeilen.length === 0 && <p className="text-sm text-muted-foreground text-center py-2">Keine Mitarbeiter.</p>}
        </div>
        <p className="text-xs text-muted-foreground">Gerechnet werden Montag bis Freitag ohne Feiertage. Standard-Anspruch ({standardAnspruch} Tage) ist in den Einstellungen, Reiter Arbeitszeit, änderbar.</p>
      </Card>

      <Card className="p-5 space-y-3">
        <p className="text-sm font-semibold">Eingetragene Abwesenheiten</p>
        {isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : liste.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">Noch keine Einträge.</p>
        ) : (
          <div className="space-y-2">
            {liste.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-3 rounded-lg border bg-card p-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold">{a.mitarbeiter}</span>
                    <span className="text-xs bg-muted px-2 py-0.5 rounded">{abwesenheitLabel(a.art)}</span>
                    <span className="text-xs text-muted-foreground">{a.von} bis {a.bis}</span>
                  </div>
                  {a.notiz && <p className="text-xs text-muted-foreground mt-1 truncate">{a.notiz}</p>}
                </div>
                <button onClick={() => delMut.mutate(a.id)} className="text-muted-foreground hover:text-destructive shrink-0" title="Eintrag löschen">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

// ─── Hauptseite ───────────────────────────────────────────────────────────────
// ─── Mobile Quick-Strip ────────────────────────────────────────────────────────
function MobileQuickStrip({
  mitarbeiter,
  auftraege,
  stundensaetze,
}: {
  mitarbeiter: Mitarbeiter[];
  auftraege: Auftrag[];
  stundensaetze: Stundensatz[];
}) {
  const { toast } = useToast();
  const [maId, setMaId] = useState(mitarbeiter[0]?.id || "");
  const [auftragId, setAuftragId] = useState<string>("none");
  const [ort, setOrt] = useState<string>("Werkstatt");
  const [leistungsart, setLeistungsart] = useState<string>("100");

  const selectedMa = mitarbeiter.find((m) => m.id === maId);
  const maName = selectedMa ? `${selectedMa.vorname} ${selectedMa.nachname}` : "";

  const { data: aktiverStempel, refetch } = useQuery<Zeiteintrag | null>({
    queryKey: ["/api/stempel/aktiv", maName],
    queryFn: () =>
      maName
        ? apiRequest("GET", `/api/stempel/aktiv?mitarbeiter_name=${encodeURIComponent(maName)}`).then((r) => r.json())
        : Promise.resolve(null),
    enabled: !!maName,
    refetchInterval: 30000,
  });

  const einMut = useMutation({
    mutationFn: () =>
      apiRequest("POST", "/api/stempel/ein", {
        mitarbeiter_name: maName,
        auftrag_id: auftragId !== "none" ? auftragId : null,
        beschreibung: "Tagesarbeitszeit",
        ort: ort || null,
        maschinenpark: null,
        leistungsart,
      }),
    onSuccess: () => {
      refetch();
      queryClient.invalidateQueries({ queryKey: ["/api/zeiteintraege"] });
      toast({ title: "✓ Eingestempelt", description: `${maName} · ${new Date().toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" })} Uhr` });
    },
    onError: (err: any) => toast({ title: "Einstempeln nicht möglich", description: fehlerText(err), variant: "destructive" }),
  });

  const ausMut = useMutation({
    mutationFn: () =>
      apiRequest("POST", "/api/stempel/aus", { mitarbeiter_name: maName }),
    onSuccess: () => {
      refetch();
      queryClient.invalidateQueries({ queryKey: ["/api/zeiteintraege"] });
      queryClient.invalidateQueries({ queryKey: ["/api/zeiteintraege/monatsauswertung"] });
      toast({ title: "✓ Ausgestempelt", description: `${maName} · ${new Date().toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" })} Uhr` });
    },
    onError: (err: any) => { refetch(); toast({ title: "Ausstempeln nicht möglich", description: fehlerText(err), variant: "destructive" }); },
  });

  const isActive = !!(aktiverStempel && aktiverStempel.id && !aktiverStempel.end_zeit);
  const isPending = einMut.isPending || ausMut.isPending;

  return (
    <div className="md:hidden">
      <Card className={`p-3 border-2 ${isActive ? "border-green-400 bg-green-50 dark:bg-green-950/20" : "border-primary/20"}`}>
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-1.5">
            <div className={`h-2 w-2 rounded-full ${isActive ? "bg-green-500 animate-pulse" : "bg-muted-foreground"}`} />
            <span className="text-xs font-semibold">
              {isActive ? `Eingestempelt seit ${aktiverStempel?.start_zeit?.slice(0,5)} Uhr` : "Nicht eingestempelt"}
            </span>
          </div>
          <span className="text-xs text-muted-foreground">Schnellerfassung</span>
        </div>

        <div className="grid grid-cols-3 gap-2 mb-2">
          <Select value={maId} onValueChange={setMaId}>
            <SelectTrigger className="h-9 text-xs">
              <SelectValue placeholder="Person" />
            </SelectTrigger>
            <SelectContent>
              {mitarbeiter.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.vorname} {m.nachname}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={auftragId} onValueChange={setAuftragId} disabled={isActive}>
            <SelectTrigger className="h-9 text-xs">
              <SelectValue placeholder="Auftrag" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Kein Auftrag</SelectItem>
              {auftraege
                .filter((a) => !["abgeschlossen","storniert"].includes(a.status))
                .slice(0, 15)
                .map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.nr} {a.titel}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>

          <Select value={ort} onValueChange={setOrt} disabled={isActive}>
            <SelectTrigger className="h-9 text-xs">
              <SelectValue placeholder="Ort" />
            </SelectTrigger>
            <SelectContent>
              {ORT_OPTIONS.map((o) => (
                <SelectItem key={o} value={o}>{o}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {!isActive && (
          <div className="mb-2 space-y-2">
            <LeistungsartSelect value={leistungsart} onChange={setLeistungsart} />
            <AbwesenheitHinweis mitarbeiterName={maName} datum={heuteCH()} />
          </div>
        )}
        {isActive && aktiverStempel?.leistungsart && aktiverStempel.leistungsart !== "100" && (
          <p className="text-xs text-muted-foreground mb-2">{leistungsartLabel(aktiverStempel.leistungsart)}</p>
        )}

        <button
          onClick={() => isActive ? ausMut.mutate() : einMut.mutate()}
          disabled={isPending || !maName}
          className={`w-full py-3 rounded-lg text-white font-bold text-sm transition-all active:scale-95 disabled:opacity-50 ${
            isActive
              ? "bg-red-500 hover:bg-red-600 active:bg-red-700"
              : "bg-green-600 hover:bg-green-700 active:bg-green-800"
          }`}
          data-testid="button-quick-stempel"
        >
          {isPending ? "…" : isActive ? "⏹ Ausstempeln" : "▶ Einstempeln"}
        </button>
      </Card>
    </div>
  );
}

export default function Zeiterfassung() {
  const { data: auftraege = [] } = useQuery<Auftrag[]>({
    queryKey: ["/api/auftraege"],
    queryFn: () => apiRequest("GET", "/api/auftraege").then((r) => r.json()),
  });

  const { data: mitarbeiter = [], isLoading: maLoading } = useQuery<Mitarbeiter[]>({
    queryKey: ["/api/mitarbeiter"],
    queryFn: () => apiRequest("GET", "/api/mitarbeiter").then((r) => r.json()),
  });

  const { data: stundensaetze = [] } = useQuery<Stundensatz[]>({
    queryKey: ["/api/stundensaetze"],
    queryFn: () => apiRequest("GET", "/api/stundensaetze").then((r) => r.json()),
  });

  return (
    <div className="p-4 md:p-8 max-w-4xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ background: "hsl(var(--primary))" }}>
          <Clock className="h-5 w-5 text-white" />
        </div>
        <div>
          <h1 className="text-xl font-bold" style={{ fontFamily: "var(--font-display)" }}>Zeiterfassung</h1>
          <p className="text-sm text-muted-foreground">Ein-/Ausstempeln, manuelle Buchung &amp; Ferien</p>
        </div>
      </div>

      {/* Mobile Quick-Strip — nur auf kleinen Bildschirmen sichtbar */}
      {!maLoading && mitarbeiter.length > 0 && (
        <MobileQuickStrip mitarbeiter={mitarbeiter} auftraege={auftraege} stundensaetze={stundensaetze} />
      )}

      {maLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : mitarbeiter.length === 0 ? (
        <Card className="p-6 text-center text-muted-foreground text-sm">
          <Users className="h-8 w-8 mx-auto mb-2 opacity-40" />
          Zuerst Mitarbeiter in der <strong>Mitarbeiterakte</strong> erfassen.
        </Card>
      ) : (
        <Tabs defaultValue="stempeluhr">
          <TabsList className="w-full grid grid-cols-3">
            <TabsTrigger value="stempeluhr" className="flex flex-col sm:flex-row items-center gap-1 text-xs h-auto py-2">
              <LogIn className="h-3.5 w-3.5" /><span>Stempeluhr</span>
            </TabsTrigger>
            <TabsTrigger value="manuell" className="flex flex-col sm:flex-row items-center gap-1 text-xs h-auto py-2">
              <Plus className="h-3.5 w-3.5" /><span>Manuell</span>
            </TabsTrigger>
            <TabsTrigger value="abwesenheiten" className="flex flex-col sm:flex-row items-center gap-1 text-xs h-auto py-2">
              <CalendarOff className="h-3.5 w-3.5" /><span>Ferien / Frei</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="stempeluhr" className="mt-4">
            <StempeluhrWidget mitarbeiter={mitarbeiter} auftraege={auftraege} stundensaetze={stundensaetze} />
          </TabsContent>

          <TabsContent value="manuell" className="mt-4">
            <ManuelleErfassung auftraege={auftraege} mitarbeiter={mitarbeiter} />
          </TabsContent>

          <TabsContent value="abwesenheiten" className="mt-4">
            <AbwesenheitenVerwaltung mitarbeiter={mitarbeiter} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
