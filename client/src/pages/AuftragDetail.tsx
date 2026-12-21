import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link, useLocation, useSearch } from "wouter";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  ArrowLeft,
  Pencil,
  Trash2,
  Upload,
  Download,
  Plus,
  Trash,
  FileText,
  Printer,
  Check,
  Clock,
  Send,
  Eye,
  ArrowRightLeft,
  MapPin,
  TrendingUp,
  TrendingDown,
  Minus,
  BarChart3,
  Calculator,
  MessageCircle,
  ShieldCheck,
  Truck,
  FileCheck,
  Package,
  AlertTriangle,
  Link2,
  Link2Off,
  Copy,
  AlertCircle,
  CheckCircle2,
  ArrowDown,
  ArrowUp,
  RefreshCw,
  Users,
  GripVertical,
  CircleCheck,
  CircleDot,
  Circle,
  MessageSquare,
  Save,
} from "lucide-react";
import PositionenTab from "@/components/PositionenTab";
import type {
  Auftrag,
  VerlaufEintrag,
  Notiz,
  Dokument,
  Status,
  Rechnung,
  RechnungsPosition,
  Zeiteintrag,
  Offerte,
  OffertePosition,
} from "@shared/schema";
import { STATUS_LABEL } from "@shared/schema";
import { STATUS_BADGE, PRIO_BADGE, formatCHF, formatDate, formatDateTime, parseZahl } from "@/lib/format";
import { cn } from "@/lib/utils";
import { downloadPdf as triggerPdfDownload } from "@/lib/pdf";
import { downloadWithAuth } from "@/lib/downloadFile";
import { useToast } from "@/hooks/use-toast";
import { useConfirm } from "@/hooks/use-confirm";
import { useAuth } from "@/lib/auth";

const openPdfInTab = (url: string, filename = "dokument.pdf") => {
  triggerPdfDownload(url, filename);
};

interface DetailData extends Auftrag {
  verlauf: VerlaufEintrag[];
  notizen: Notiz[];
  dokumente: Dokument[];
}

interface Props {
  id: string;
}

function StatusPipeline({
  current,
  onChange,
  disabled,
}: {
  current: Status;
  onChange: (s: Status) => void;
  disabled?: boolean;
}) {
  const isCancelled = current === "storniert";
  const { confirm: confirmStatus, ConfirmDialog: StatusConfirmDialog } = useConfirm();

  // Dynamische Pipeline aus DB laden
  const { data: pipeline = [] } = useQuery<{ id: string; label: string; reihenfolge: number; farbe: string }[]>({
    queryKey: ["/api/einstellungen/status-pipeline"],
    queryFn: () => apiRequest("GET", "/api/einstellungen/status-pipeline").then(r => r.json()),
    staleTime: 60_000,
  });

  if (pipeline.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
        Keine Status-Pipeline konfiguriert. Bitte in Einstellungen → Status-Pipeline anlegen.
      </div>
    );
  }

  const steps = pipeline;

  // Aktuellen Index bestimmen — per label-Vergleich (case-insensitive)
  const currentLabel = STATUS_LABEL[current] ?? current;
  const currentIdx = steps.findIndex(s => s.label.toLowerCase() === currentLabel.toLowerCase());

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-stretch gap-1.5 flex-wrap">
        {steps.map((s, i) => {
          const done = currentIdx >= i && !isCancelled;
          const active = currentIdx === i && !isCancelled;
          return (
            <button
              key={s.id}
              type="button"
              disabled={disabled}
              onClick={async () => {
                // Versuche passenden Status-Key zu finden, sonst label direkt
                const matchKey = (Object.keys(STATUS_LABEL) as Status[]).find(
                  k => STATUS_LABEL[k].toLowerCase() === s.label.toLowerCase()
                );
                if (!matchKey || matchKey === current) return;
                const ok = await confirmStatus({
                  title: "Status ändern?",
                  description: `Auftragsstatus wird von "${STATUS_LABEL[current] ?? current}" auf "${s.label}" geändert.`,
                  confirmLabel: "Status ändern",
                });
                if (ok) onChange(matchKey);
              }}
              className={cn(
                "min-w-[calc(50%-0.2rem)] sm:min-w-0 sm:flex-1 basis-[calc(50%-0.2rem)] sm:basis-0 px-2 sm:px-3 py-2 text-xs font-medium rounded-md border transition-colors",
                active
                  ? "bg-primary text-primary-foreground border-primary"
                  : done
                  ? "bg-primary/10 text-primary border-primary/30"
                  : "bg-muted/40 text-muted-foreground border-border hover:bg-muted"
              )}
              data-testid={`pipeline-${s.id}`}
            >
              <div className="flex items-center gap-1.5 justify-center">
                {done && <Check className="h-3 w-3 shrink-0" />}
                <span className="text-[10px] opacity-70 shrink-0">{i + 1}.</span>
                <span className="truncate">{s.label}</span>
              </div>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        disabled={disabled}
        onClick={async () => {
          if (isCancelled) return;
          const ok = await confirmStatus({
            title: "Auftrag stornieren?",
            description: "Der Auftrag wird als storniert markiert. Diese Aktion kann später wieder geändert werden, ist aber nicht rückgängig zu machen ohne erneuten Statuswechsel.",
            confirmLabel: "Stornieren",
          });
          if (ok) onChange("storniert");
        }}
        className={cn(
          "self-start text-xs px-3 py-1.5 rounded-md border transition-colors",
          isCancelled
            ? "bg-destructive text-destructive-foreground border-destructive"
            : "text-destructive border-destructive/30 hover:bg-destructive/10"
        )}
        data-testid="pipeline-storniert"
      >
        Storniert
      </button>
      <StatusConfirmDialog />
    </div>
  );
}

function NotizenTab({ id, notizen }: { id: string; notizen: Notiz[] }) {
  const [text, setText] = useState("");
  const { toast } = useToast();

  const addMut = useMutation({
    mutationFn: async () => {
      const r = await apiRequest("POST", `/api/auftraege/${id}/notizen`, { text });
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id] });
      setText("");
      toast({ title: "Notiz hinzugefügt" });
    },
    onError: (e: Error) =>
      toast({ title: "Fehler", description: e.message, variant: "destructive" }),
  });
  const delMut = useMutation({
    mutationFn: async (nid: string) => {
      await apiRequest("DELETE", `/api/auftraege/${id}/notizen/${nid}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id] });
      toast({ title: "Notiz gelöscht" });
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2">
        <Textarea
          data-testid="input-notiz"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Neue Notiz…"
          rows={3}
        />
        <Button
          data-testid="button-add-notiz"
          onClick={() => text.trim() && addMut.mutate()}
          disabled={!text.trim() || addMut.isPending}
          className="self-end bg-secondary hover:bg-secondary/90 text-white"
          size="sm"
        >
          <Plus className="h-4 w-4 mr-1" />
          Notiz speichern
        </Button>
      </div>
      <div className="space-y-3">
        {notizen.length === 0 ? (
          <div className="text-sm text-muted-foreground py-6 text-center">
            Noch keine Notizen.
          </div>
        ) : (
          notizen.map((n) => (
            <div
              key={n.id}
              className="p-3 rounded border bg-muted/30"
              data-testid={`notiz-${n.id}`}
            >
              <div className="flex justify-between items-start gap-2">
                <div className="text-xs text-muted-foreground">
                  {formatDateTime(n.datum)}
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-6 w-6"
                  onClick={() => delMut.mutate(n.id)}
                >
                  <Trash className="h-3 w-3" />
                </Button>
              </div>
              <p className="text-sm whitespace-pre-wrap mt-1">{n.text}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function DokumenteTab({ id, dokumente }: { id: string; dokumente: Dokument[] }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [kat, setKat] = useState("Plan/Zeichnung");
  const [beschreibung, setBeschreibung] = useState("");
  const { toast } = useToast();
  const { confirm: confirmDelete, ConfirmDialog: DokumentConfirmDialog } = useConfirm();

  const uploadMut = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("kat", kat);
      fd.append("beschreibung", beschreibung);
      const API_BASE = "__PORT_5000__".startsWith("__") ? "" : "__PORT_5000__";
      const r = await fetch(`${API_BASE}/api/auftraege/${id}/dokumente`, {
        method: "POST",
        body: fd,
      });
      if (!r.ok) {
        // Server liefert {"message": "..."} - nur den Text anzeigen, nicht das rohe JSON.
        const raw = await r.text();
        let msg = raw;
        try {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed.message === "string") msg = parsed.message;
        } catch {
          /* kein JSON: Rohtext verwenden */
        }
        throw new Error(msg || `Upload fehlgeschlagen (${r.status})`);
      }
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id] });
      if (fileRef.current) fileRef.current.value = "";
      setBeschreibung("");
      toast({ title: "Datei hochgeladen" });
    },
    onError: (e: Error) =>
      toast({ title: "Fehler beim Upload", description: e.message, variant: "destructive" }),
  });

  const delMut = useMutation({
    mutationFn: async (did: string) => {
      await apiRequest("DELETE", `/api/auftraege/${id}/dokumente/${did}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id] });
      toast({ title: "Datei gelöscht" });
    },
  });

  const handleDelete = async (dokument: Dokument) => {
    const confirmed = await confirmDelete({
      title: "Dokument löschen?",
      description: `„${dokument.name}“ wird endgültig gelöscht. Diese Aktion kann nicht rückgängig gemacht werden.`,
    });
    if (confirmed) delMut.mutate(dokument.id);
  };

  return (
    <div className="space-y-4">
      <Card className="p-4 bg-muted/20">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <Label>Kategorie</Label>
            <Select value={kat} onValueChange={setKat}>
              <SelectTrigger className="mt-1" data-testid="select-doc-kat">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Plan/Zeichnung">Plan/Zeichnung</SelectItem>
                <SelectItem value="Angebot">Angebot</SelectItem>
                <SelectItem value="Rechnung">Rechnung</SelectItem>
                <SelectItem value="Foto">Foto</SelectItem>
                <SelectItem value="Sonstiges">Sonstiges</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="md:col-span-2">
            <Label>Beschreibung (optional)</Label>
            <Input
              data-testid="input-doc-beschreibung"
              value={beschreibung}
              onChange={(e) => setBeschreibung(e.target.value)}
              className="mt-1"
            />
          </div>
        </div>
        <div className="mt-3 flex gap-2 items-center">
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.dwg,.dxf,.png,.jpg,.jpeg,.step,.stp,.xlsx,.zip,application/pdf,image/*"
            data-testid="input-file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) uploadMut.mutate(f);
            }}
            className="text-sm flex-1"
          />
          <Upload className="h-4 w-4 text-muted-foreground" />
        </div>
        {uploadMut.isPending && (
          <p className="text-xs text-muted-foreground mt-2">Lädt hoch…</p>
        )}
      </Card>

      <div className="space-y-2">
        {dokumente.length === 0 ? (
          <div className="text-sm text-muted-foreground py-6 text-center">
            Noch keine Dokumente hochgeladen.
          </div>
        ) : (
          dokumente.map((d) => (
            <div
              key={d.id}
              className="flex items-center justify-between gap-2 p-3 rounded border bg-card"
              data-testid={`doc-${d.id}`}
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <FileText className="h-5 w-5 text-muted-foreground shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-sm truncate">{d.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {d.kat} · {(d.size_bytes / 1024).toFixed(1)} KB · {formatDate(d.datum)}
                  </div>
                  {d.beschreibung && (
                    <div className="text-xs text-muted-foreground mt-0.5">{d.beschreibung}</div>
                  )}
                </div>
              </div>
              <div className="flex gap-1">
                <Button
                  size="icon"
                  variant="ghost"
                  data-testid={`button-download-${d.id}`}
                  onClick={async () => {
                    try {
                      await downloadWithAuth(`/api/auftraege/${id}/dokumente/${d.id}/download`, d.name);
                    } catch (error) {
                      toast({
                        title: "Download fehlgeschlagen",
                        description: error instanceof Error ? error.message : "Das Dokument konnte nicht heruntergeladen werden.",
                        variant: "destructive",
                      });
                    }
                  }}
                >
                    <Download className="h-4 w-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  data-testid={`button-delete-doc-${d.id}`}
                  onClick={() => void handleDelete(d)}
                  disabled={delMut.isPending}
                >
                  <Trash className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
      <DokumentConfirmDialog />
    </div>
  );
}

function rechnungZahlungsBadge(r: Rechnung) {
  if (r.bezahlt_am) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-green-100 text-green-700 border border-green-200">
        <CheckCircle2 className="w-3 h-3" /> Bezahlt {r.bezahlt_am}
      </span>
    );
  }
  if (!r.faellig_datum) return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-muted text-muted-foreground border">Offen</span>
  );
  const faellig = new Date(r.faellig_datum);
  const heute = new Date(); heute.setHours(0,0,0,0);
  if (faellig < heute) return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700 border border-red-200">
      <AlertCircle className="w-3 h-3" /> Überfällig
    </span>
  );
  const diffDays = Math.ceil((faellig.getTime() - heute.getTime()) / (1000*60*60*24));
  if (diffDays <= 7) return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-700 border border-amber-200">
      <Clock className="w-3 h-3" /> Fällig in {diffDays}d
    </span>
  );
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
      <Clock className="w-3 h-3" /> Fällig {formatDate(r.faellig_datum!)}
    </span>
  );
}

// Formular-Variante von RechnungsPosition: menge/einzelpreis dürfen während der Eingabe
// auch Rohtext (string) sein, damit Zwischenzustände wie "3." oder "2,5" nicht sofort zu
// einer Zahl gezwungen werden. Vor dem Senden an die API wird via parseZahl() konvertiert.
type RechnungsPositionForm = Omit<RechnungsPosition, "menge" | "einzelpreis"> & {
  menge: string | number;
  einzelpreis: string | number;
};

type FremdmontageVorschau = {
  satz: number;
  laufend: number;
  stunden: number;
  netto: number;
  zeilen: { beschreibung: string; menge: number; einheit: string; einzelpreis: number; betrag: number }[];
};

// Rechnung aus gestempelten Fremdmontage-Stunden: pro Mitarbeiter und Tag eine Zeile,
// dazu optional Zusatzpositionen (z.B. Verbrauchsmaterial).
function FremdmontageRechnung({ id }: { id: string }) {
  const { toast } = useToast();
  const [zusatz, setZusatz] = useState<{ beschreibung: string; menge: string; einzelpreis: string }[]>([]);
  const [faellig, setFaellig] = useState("");

  const { data } = useQuery<FremdmontageVorschau>({
    queryKey: ["/api/auftraege", id, "fremdmontage-rechnung"],
    queryFn: async () => {
      const r = await apiRequest("GET", `/api/auftraege/${id}/fremdmontage-rechnung`);
      return r.json();
    },
    staleTime: 0,
    refetchOnMount: "always",
  });

  const erstellen = useMutation({
    mutationFn: async () => {
      const r = await apiRequest("POST", `/api/auftraege/${id}/rechnungen/fremdmontage`, {
        zusatzpositionen: zusatz.map((z) => ({
          beschreibung: z.beschreibung,
          menge: parseZahl(z.menge) || 0,
          einzelpreis: parseZahl(z.einzelpreis) || 0,
        })),
        faellig_datum: faellig || null,
      });
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id, "fremdmontage-rechnung"] });
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id, "rechnungen"] });
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id, "zeit"] });
      queryClient.invalidateQueries({ queryKey: ["/api/zeiteintraege"] });
      queryClient.invalidateQueries({ queryKey: ["/api/rechnungen"] });
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege"] });
      setZusatz([]);
      setFaellig("");
      toast({ title: "Rechnung erstellt", description: "Die Stunden sind jetzt verrechnet. Das PDF findest du unten in der Liste." });
    },
    onError: (e: Error) => toast({ title: "Fehler", description: e.message, variant: "destructive" }),
  });

  if (!data || (data.zeilen.length === 0 && data.laufend === 0)) return null;

  const zusatzSumme = zusatz.reduce((s, z) => s + (parseZahl(z.menge) || 0) * (parseZahl(z.einzelpreis) || 0), 0);
  const netto = data.netto + zusatzSumme;
  const satzFehlt = data.satz <= 0;

  return (
    <Card className="p-4 border-[#6b4c2a]/40" data-testid="card-fremdmontage-rechnung">
      <h3 className="font-semibold mb-1" style={{ fontFamily: "var(--font-display)" }}>
        Rechnung aus Fremdmontage-Stunden
      </h3>
      <p className="text-xs text-muted-foreground mb-3">
        Alle noch nicht verrechneten Stunden mit Ort Fremdmontage. Pro Tag und Mitarbeiter eine Zeile.
      </p>

      {satzFehlt && (
        <p className="text-sm text-red-600 mb-3">
          Der Stundensatz für Fremdmontage ist noch nicht eingetragen. Bitte zuerst in den Einstellungen eintragen.
        </p>
      )}
      {data.laufend > 0 && (
        <p className="text-sm text-amber-700 mb-3">
          Es läuft noch eine Stempelung. Diese Zeit ist nicht in der Rechnung, bis der Mitarbeiter ausgestempelt hat.
        </p>
      )}

      {data.zeilen.length > 0 && (
        <div className="space-y-2">
          {data.zeilen.map((z, i) => {
            const [titel, ...rest] = z.beschreibung.split("\n");
            return (
              <div key={i} className="flex items-start justify-between gap-3 border rounded-lg p-2 text-sm bg-white dark:bg-card">
                <div className="min-w-0">
                  <div className="font-medium">{titel}</div>
                  <div className="text-xs text-muted-foreground">{rest.join(" ")}</div>
                </div>
                <div className="text-right whitespace-nowrap">
                  <div>{z.menge.toFixed(2)} {z.einheit} × {z.einzelpreis.toFixed(2)}</div>
                  <div className="font-semibold">CHF {z.betrag.toFixed(2)}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-4 space-y-2">
        <Label className="text-xs">Zusätzliche Positionen (z.B. Verbrauchsmaterial)</Label>
        {zusatz.map((z, i) => (
          <div key={i} className="grid grid-cols-12 gap-2 items-end">
            <div className="col-span-12 md:col-span-6">
              <Input placeholder="Beschreibung" value={z.beschreibung}
                onChange={(e) => setZusatz((a) => a.map((x, j) => (j === i ? { ...x, beschreibung: e.target.value } : x)))} />
            </div>
            <div className="col-span-4 md:col-span-2">
              <Input inputMode="decimal" placeholder="Menge" value={z.menge}
                onChange={(e) => setZusatz((a) => a.map((x, j) => (j === i ? { ...x, menge: e.target.value } : x)))} />
            </div>
            <div className="col-span-5 md:col-span-3">
              <Input inputMode="decimal" placeholder="Preis CHF" value={z.einzelpreis}
                onChange={(e) => setZusatz((a) => a.map((x, j) => (j === i ? { ...x, einzelpreis: e.target.value } : x)))} />
            </div>
            <div className="col-span-3 md:col-span-1">
              <Button size="sm" variant="ghost" className="h-9 w-9 p-0 text-red-500"
                onClick={() => setZusatz((a) => a.filter((_, j) => j !== i))}>
                <Trash className="w-3 h-3" />
              </Button>
            </div>
          </div>
        ))}
        <Button type="button" size="sm" variant="outline"
          onClick={() => setZusatz((a) => [...a, { beschreibung: "", menge: "1", einzelpreis: "" }])}>
          <Plus className="h-3 w-3 mr-1" /> Position hinzufügen
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4 items-end">
        <div>
          <Label className="text-xs">Fälligkeitsdatum (leer = in 30 Tagen)</Label>
          <Input type="date" value={faellig} onChange={(e) => setFaellig(e.target.value)} />
        </div>
        <div className="text-right text-sm">
          <div>{data.stunden.toFixed(2)} Std. · Total netto</div>
          <div className="text-lg font-bold">CHF {netto.toFixed(2)}</div>
          <div className="text-[10px] text-muted-foreground">MWST wird im PDF dazugerechnet</div>
        </div>
      </div>

      <Button className="mt-4" disabled={satzFehlt || data.zeilen.length === 0 || erstellen.isPending}
        onClick={() => erstellen.mutate()} data-testid="button-fremdmontage-rechnung">
        Rechnung erstellen
      </Button>
    </Card>
  );
}

function RechnungenTab({
  id,
  auftrag,
  preiseSichtbar,
}: {
  id: string;
  auftrag: Auftrag;
  preiseSichtbar: boolean;
}) {
  const [positionen, setPositionen] = useState<RechnungsPositionForm[]>([
    { beschreibung: "", menge: 1, einzelpreis: 0, betrag: 0 },
  ]);
  const [faellig, setFaellig] = useState("");
  const [notiz, setNotiz] = useState("");
  const { toast } = useToast();
  const { confirm: confirmAction, ConfirmDialog: RechnungConfirmDialog } = useConfirm();

  const { data: rechnungen = [] } = useQuery<Rechnung[]>({
    queryKey: ["/api/auftraege", id, "rechnungen"],
    queryFn: async () => {
      const r = await apiRequest("GET", `/api/auftraege/${id}/rechnungen`);
      return r.json();
    },
  });

  const bezahltMut = useMutation({
    mutationFn: async ({ rid, bezahlt_am }: { rid: string; bezahlt_am: string | null }) => {
      const r = await apiRequest("PATCH", `/api/rechnungen/${rid}`, { bezahlt_am });
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id, "rechnungen"] });
      queryClient.invalidateQueries({ queryKey: ["/api/rechnungen"] });
      toast({ title: "Zahlungsstatus aktualisiert" });
    },
    onError: (e: Error) => toast({ title: "Fehler", description: e.message, variant: "destructive" }),
  });

  const deleteRechnungMut = useMutation({
    mutationFn: async (rid: string) => {
      const r = await apiRequest("DELETE", `/api/rechnungen/${rid}`);
      if (!r.ok) throw new Error(await r.text());
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id, "rechnungen"] });
      queryClient.invalidateQueries({ queryKey: ["/api/rechnungen"] });
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege"] });
      toast({ title: "Rechnung gelöscht" });
    },
    onError: (e: Error) => toast({ title: "Fehler", description: e.message, variant: "destructive" }),
  });

  // Menge/Einzelpreis werden während der Eingabe als Rohtext gehalten (nicht als Number),
  // damit Zwischenzustände wie "3." oder "2," nicht sofort verstümmelt werden. Für Anzeige
  // und Speichern wird erst hier robust zu einer Zahl geparst (Komma wird wie Punkt behandelt).
  const total = positionen.reduce(
    (s, p) => s + (parseZahl(p.menge) || 0) * (parseZahl(p.einzelpreis) || 0),
    0
  );

  const createMut = useMutation({
    mutationFn: async () => {
      const r = await apiRequest("POST", `/api/auftraege/${id}/rechnungen`, {
        positionen: positionen.map((p) => ({
          ...p,
          menge: parseZahl(p.menge) || 0,
          einzelpreis: parseZahl(p.einzelpreis) || 0,
          betrag: (parseZahl(p.menge) || 0) * (parseZahl(p.einzelpreis) || 0),
        })),
        notiz,
        faellig_datum: faellig || null,
        waehrung: auftrag.waehrung || "CHF",
      });
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id, "rechnungen"] });
      queryClient.invalidateQueries({ queryKey: ["/api/rechnungen"] }); // Sync globale Rechnungsliste
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege"] }); // Sync Dashboard
      setPositionen([{ beschreibung: "", menge: 1, einzelpreis: 0, betrag: 0 }]);
      setFaellig("");
      setNotiz("");
      toast({ title: "Rechnung erstellt", description: "Rechnung wurde gespeichert und ist in der Rechnungsübersicht sichtbar." });
    },
    onError: (e: Error) =>
      toast({ title: "Fehler", description: e.message, variant: "destructive" }),
  });

  // Rohtext im Feld behalten (String), Zahl wird erst bei Bedarf geparst (siehe parseZahl).
  // So kann der Nutzer "3." oder "2,5" eintippen, ohne dass das Feld sich selbst korrigiert.
  const updatePos = (i: number, field: keyof RechnungsPositionForm, value: any) => {
    setPositionen((arr) => {
      const next = [...arr];
      (next[i] as any)[field] = field === "beschreibung" ? value : value;
      return next;
    });
  };

  const downloadPdf = async (rid: string, nr: string) => {
    const API_BASE = "__PORT_5000__".startsWith("__") ? "" : "__PORT_5000__";
    try {
      const r = await fetch(`${API_BASE}/api/auftraege/${id}/rechnungen/${rid}/pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ansprechpersonIntern: auftrag.verantwortlicher || "" }),
      });
      if (r.status === 400) {
        // Keine PDF-Vorlage hinterlegt
        const body = await r.json().catch(() => ({ message: "Keine PDF-Vorlage" }));
        toast({
          title: "PDF-Vorlage fehlt",
          description: body.message,
          variant: "destructive",
        });
        return;
      }
      if (!r.ok) throw new Error(await r.text());
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      openPdfInTab(url, `Rechnung_${nr}.pdf`);
      toast({ title: "PDF heruntergeladen", description: `Rechnung ${nr} — wird im Browser geöffnet` });
    } catch (e: any) {
      toast({ title: "Fehler", description: e.message, variant: "destructive" });
    }
  };

  return (
    <div className="space-y-6">
      {preiseSichtbar && <FremdmontageRechnung id={id} />}
      {preiseSichtbar && <Card className="p-4">
        <h3 className="font-semibold mb-3" style={{ fontFamily: "var(--font-display)" }}>
          Neue Rechnung
        </h3>


        <div className="space-y-3">
          {positionen.map((p, i) => (
            <div key={i} className="border rounded-lg p-3 space-y-2 bg-white dark:bg-card">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#6b4c2a]">Pos. {i + 1}</span>
                <Button size="sm" variant="ghost" className="h-6 w-6 p-0 text-red-500"
                  onClick={() => setPositionen((arr) => arr.filter((_, j) => j !== i))}
                  disabled={positionen.length === 1}>
                  <Trash className="w-3 h-3" />
                </Button>
              </div>
              <div>
                <Label className="text-xs">Beschreibung (Titel + Details)</Label>
                <Textarea
                  value={p.beschreibung}
                  onChange={(e) => updatePos(i, "beschreibung", e.target.value)}
                  placeholder={"Erste Zeile = Titel (fett im PDF)\nWeitere Zeilen = Unterpunkte\nz.B.:\nHauseingangstüre\nWärme gedämmt\nEinbruchsklasse RC2"}
                  rows={4}
                  className="text-sm font-mono mt-1"
                  data-testid={`input-pos-beschreibung-${i}`}
                />
                <p className="text-[10px] text-muted-foreground mt-0.5">↵ Enter = neue Zeile wird als Unterpunkt im PDF dargestellt</p>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <Label className="text-xs">Menge</Label>
                  <Input type="text" inputMode="decimal" value={p.menge}
                    onChange={(e) => updatePos(i, "menge", e.target.value)}
                    data-testid={`input-pos-menge-${i}`} />
                </div>
                <div>
                  <Label className="text-xs">Einzelpreis CHF</Label>
                  <Input type="text" inputMode="decimal" value={p.einzelpreis}
                    onChange={(e) => updatePos(i, "einzelpreis", e.target.value)}
                    data-testid={`input-pos-preis-${i}`} />
                </div>
                <div>
                  <Label className="text-xs">Betrag CHF</Label>
                  <div className="h-10 flex items-center px-3 rounded-md border bg-muted text-sm font-semibold">
                    {(parseZahl(p.menge) * parseZahl(p.einzelpreis)).toFixed(2)}
                  </div>
                </div>
              </div>
            </div>
          ))}
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="button-add-pos"
            onClick={() =>
              setPositionen((arr) => [
                ...arr,
                { beschreibung: "", menge: 1, einzelpreis: 0, betrag: 0 },
              ])
            }
          >
            <Plus className="h-3 w-3 mr-1" /> Position hinzufügen
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
          <div>
            <Label>Fälligkeitsdatum</Label>
            <Input
              type="date"
              value={faellig}
              onChange={(e) => setFaellig(e.target.value)}
              className="mt-1"
              data-testid="input-faellig"
            />
          </div>
          <div className="text-right md:pt-6">
            <div className="text-xs text-muted-foreground">Gesamtbetrag</div>
            <div
              className="text-xl font-bold tabular-nums"
              style={{ fontFamily: "var(--font-display)" }}
            >
              {formatCHF(total, auftrag.waehrung)}
            </div>
          </div>
        </div>

        <div className="mt-3">
          <Label>Notiz</Label>
          <Textarea
            value={notiz}
            onChange={(e) => setNotiz(e.target.value)}
            rows={2}
            className="mt-1"
            data-testid="input-notiz-rechnung"
          />
        </div>

        <div className="flex justify-end mt-4">
          <Button
            data-testid="button-create-rechnung"
            onClick={() => createMut.mutate()}
            disabled={createMut.isPending || total <= 0}
            className="bg-secondary hover:bg-secondary/90 text-white"
          >
            <Plus className="h-4 w-4 mr-2" />
            Rechnung speichern
          </Button>
        </div>
      </Card>}

      <div>
        <h3 className="font-semibold mb-3" style={{ fontFamily: "var(--font-display)" }}>
          Gespeicherte Rechnungen
        </h3>
        {!rechnungen || rechnungen.length === 0 ? (
          <div className="text-sm text-muted-foreground py-4 text-center">
            Noch keine Rechnungen für diesen Auftrag.
          </div>
        ) : (
          <div className="space-y-2">
            {rechnungen.map((r) => (
              <div
                key={r.id}
                className={`rounded border bg-card p-3 space-y-2 ${r.bezahlt_am ? "opacity-75" : ""}`}
                data-testid={`rechnung-${r.id}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-sm font-semibold">{r.nr}</span>
                      {rechnungZahlungsBadge(r)}
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5">
                      {formatDate(r.erstellt)}
                      {r.faellig_datum && ` · fällig ${formatDate(r.faellig_datum)}`} ·{" "}
                      {Array.isArray(r.positionen) ? r.positionen.length : 0} Pos.
                    </div>
                  </div>
                  {preiseSichtbar && (
                    <div className="text-right">
                      <div className={`font-bold tabular-nums ${r.bezahlt_am ? "text-green-700 line-through" : ""}`}>
                        {formatCHF(r.betrag, r.waehrung)}
                      </div>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {preiseSichtbar && (
                    <Button
                      size="sm"
                      variant="outline"
                      data-testid={`button-pdf-${r.id}`}
                      onClick={() => downloadPdf(r.id, r.nr)}
                      className="h-7 text-xs"
                    >
                      <Printer className="h-3 w-3 mr-1" />
                      PDF
                    </Button>
                  )}
                  {r.bezahlt_am ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs text-muted-foreground"
                      onClick={() => bezahltMut.mutate({ rid: r.id, bezahlt_am: null })}
                      disabled={bezahltMut.isPending}
                      data-testid={`button-unbezahlt-${r.id}`}
                    >
                      Als offen markieren
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs border-green-300 text-green-700 hover:bg-green-50"
                      onClick={() => bezahltMut.mutate({ rid: r.id, bezahlt_am: new Date().toISOString().slice(0,10) })}
                      disabled={bezahltMut.isPending}
                      data-testid={`button-bezahlt-${r.id}`}
                    >
                      <CheckCircle2 className="h-3 w-3 mr-1" />
                      Als bezahlt markieren
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs text-red-500 hover:text-red-700 hover:bg-red-50 ml-auto"
                    data-testid={`button-delete-rechnung-${r.id}`}
                    disabled={deleteRechnungMut.isPending}
                    onClick={async () => {
                      if (await confirmAction({ title: `Rechnung ${r.nr} löschen?`, description: "Die Rechnung wird dauerhaft gelöscht." })) {
                        deleteRechnungMut.mutate(r.id);
                      }
                    }}
                  >
                    <Trash className="h-3 w-3 mr-1" />
                    Löschen
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      <RechnungConfirmDialog />
    </div>
  );
}

// ─── Zeiterfassung Tab ───────────────────────────────────────────────────────

// ─── Offerten Tab ──────────────────────────────────────────────────────────────

// Formular-Variante von OffertePosition: menge/einzelpreis dürfen während der Eingabe
// Rohtext (string) sein, damit Zwischenzustände wie "3." oder "2,5" nicht sofort zu einer
// Zahl gezwungen werden. Beim Laden/Speichern wird zu/von OffertePosition konvertiert.
type OffertePositionForm = Omit<OffertePosition, "menge" | "einzelpreis"> & {
  menge: string | number;
  einzelpreis: string | number;
};

function OffertenTab({ id, auftrag, vorlage, onVorlageUebernommen, preiseSichtbar }: {
  id: string;
  auftrag: Auftrag;
  /** Positionen aus dem Positionen-Tab, die in die Maske vorgeladen werden sollen. */
  vorlage?: OffertePosition[] | null;
  onVorlageUebernommen?: () => void;
  preiseSichtbar: boolean;
}) {
  const { toast } = useToast();
  const { confirm: confirmAction, ConfirmDialog: OfferteConfirmDialog } = useConfirm();
  const API_BASE = "__PORT_5000__".startsWith("__") ? "" : "__PORT_5000__";

  // MWST-Satz zentral aus den Einstellungen laden statt hardcoded — bei künftigen
  // Satzänderungen (wie zuletzt 7.7% → 8.1%) reicht die Anpassung an einer Stelle.
  const { data: einstellungenList = [] } = useQuery<{ schluessel: string; wert: string }[]>({
    queryKey: ["/api/einstellungen"],
    queryFn: () => apiRequest("GET", "/api/einstellungen").then(r => r.json()),
    staleTime: 60_000,
  });
  const mwstSatz = (() => {
    const raw = einstellungenList.find(e => e.schluessel === "mwst_satz")?.wert;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : 8.1;
  })();

  // Form state
  const [ansprechpartner, setAnsprechpartner] = useState(auftrag.verantwortlicher || "");
  const [telefon, setTelefon] = useState(auftrag.kunde_telefon || "");
  const [email, setEmail] = useState(auftrag.kunde_email || "");
  const [anrede, setAnrede] = useState("Herr");
  const [empfaengerName, setEmpfaengerName] = useState(auftrag.kunde || "");
  // Adresse aufsplitten: Strasse / PLZ Ort
  const _initAdr = (() => {
    const raw = auftrag.kunde_adresse || "";
    if (!raw) return { str: "", plz: "" };
    const lines = raw.split(/\n|\r/).map((l: string) => l.trim()).filter(Boolean);
    if (lines.length >= 2) return { str: lines.slice(0, -1).join(", "), plz: lines[lines.length - 1] };
    const m = raw.match(/^(.+?)\s+(\d{4,5}\s+.+)$/);
    if (m) return { str: m[1].trim(), plz: m[2].trim() };
    return { str: raw, plz: "" };
  })();
  const [empfaengerStr, setEmpfaengerStr] = useState(_initAdr.str);
  const [empfaengerPlz, setEmpfaengerPlz] = useState(_initAdr.plz);
  const [projektBeschr, setProjektBeschr] = useState(auftrag.titel || "");
  const [introText, setIntroText] = useState("Wir danken für Ihre Anfrage und erlauben uns, Ihnen für die beschriebenen Arbeiten folgende Offerte zu unterbreiten.");
  const [liefertermin, setLiefertermin] = useState("nach Absprache");
  const [zahlungsbed, setZahlungsbed] = useState("30 Tage netto");
  const [gueltigkeit, setGueltigkeit] = useState("30 Tage");
  const [schlussText, setSchlussText] = useState("");
  const [datum, setDatum] = useState(new Date().toISOString().slice(0, 10));
  const [rabatt, setRabatt] = useState(0);
  const [positionen, setPositionen] = useState<OffertePositionForm[]>([
    { nr: 1, titel: "", beschreibung: "", menge: 1, einheit: "Stk.", einzelpreis: 0, total: 0 },
  ]);
  const [showForm, setShowForm] = useState(false);
  const [editOfferte, setEditOfferte] = useState<Offerte | null>(null);
  const [pdfLoading, setPdfLoading] = useState<string | null>(null);

  const { data: offerten = [], isLoading } = useQuery<Offerte[]>({
    queryKey: ["/api/auftraege", id, "offerten"],
    queryFn: () => apiRequest("GET", `/api/auftraege/${id}/offerten`).then(r => r.json()),
  });

  // Rohtext-Positionen (menge/einzelpreis können während der Eingabe Strings sein) vor dem
  // Senden an die API in echte Zahlen umwandeln — unterstützt Punkt und Komma als Trennzeichen.
  const positionenFuerApi = (): OffertePosition[] =>
    positionen.map(p => ({
      ...p,
      menge: parseZahl(p.menge),
      einzelpreis: parseZahl(p.einzelpreis),
      total: parseZahl(p.menge) * parseZahl(p.einzelpreis),
    }));

  const updateMutation = useMutation({
    mutationFn: (oid: string) => apiRequest("PATCH", `/api/offerten/${oid}`, {
      ansprechpartner, telefon, email, anrede,
      empfaenger_name: empfaengerName,
      empfaenger_strasse: empfaengerStr,
      empfaenger_plz_ort: empfaengerPlz,
      projekt_beschreibung: projektBeschr,
      intro_text: introText,
      positionen: positionenFuerApi(),
      rabatt_prozent: rabatt,
      mwst_prozent: mwstSatz,
      liefertermin, zahlungsbedingungen: zahlungsbed,
      gueltigkeit, schluss_text: schlussText, datum,
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id, "offerten"] });
      queryClient.invalidateQueries({ queryKey: ["/api/offerten"] });
      setShowForm(false);
      setEditOfferte(null);
      toast({ title: "Offerte aktualisiert ✓" });
    },
    onError: (e: any) => toast({ title: "Fehler", description: e.message, variant: "destructive" }),
  });

  const openEditForm = (o: Offerte) => {
    setEditOfferte(o);
    setAnrede(o.anrede || "Herr");
    setEmpfaengerName(o.empfaenger_name || "");
    setEmpfaengerStr(o.empfaenger_strasse || "");
    setEmpfaengerPlz(o.empfaenger_plz_ort || "");
    setAnsprechpartner(o.ansprechpartner || "");
    setTelefon(o.telefon || "");
    setEmail(o.email || "");
    setProjektBeschr(o.projekt_beschreibung || "");
    setIntroText(o.intro_text || "");
    setSchlussText(o.schluss_text || "");
    setDatum(o.datum || new Date().toISOString().slice(0, 10));
    setRabatt(Number(o.rabatt_prozent) || 0);
    setLiefertermin(o.liefertermin || "nach Vereinbarung");
    setZahlungsbed(o.zahlungsbedingungen || "30 Tage netto");
    setGueltigkeit(o.gueltigkeit || "30 Tage");
    const pos: OffertePosition[] = Array.isArray(o.positionen) ? o.positionen as OffertePosition[] : [];
    setPositionen(pos.length > 0 ? pos : [{ nr: 1, titel: "", beschreibung: "", menge: 1, einheit: "Stk.", einzelpreis: 0, total: 0 }]);
    setShowForm(true);
    setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 100);
  };

  // Positionen aus dem Positionen-Tab vorladen. Bewusst nur in die Maske — gespeichert
  // wird erst, wenn der Benutzer die Positionen geprüft und "Offerte speichern" gedrückt hat.
  useEffect(() => {
    if (!vorlage || vorlage.length === 0) return;
    setEditOfferte(null);
    setPositionen(vorlage.map((p, i) => ({ ...p, nr: i + 1 })));
    setShowForm(true);
    onVorlageUebernommen?.();
    setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 100);
  }, [vorlage]);

  const createMutation = useMutation({
    mutationFn: () => apiRequest("POST", `/api/auftraege/${id}/offerten`, {
      ansprechpartner, telefon, email, anrede,
      empfaenger_name: empfaengerName,
      empfaenger_strasse: empfaengerStr,
      empfaenger_plz_ort: empfaengerPlz,
      projekt_beschreibung: projektBeschr,
      intro_text: introText,
      positionen: positionenFuerApi(),
      rabatt_prozent: rabatt,
      mwst_prozent: mwstSatz,
      liefertermin, zahlungsbedingungen: zahlungsbed,
      gueltigkeit, schluss_text: schlussText, datum,
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id, "offerten"] });
      queryClient.invalidateQueries({ queryKey: ["/api/offerten"] });
      setShowForm(false);
      toast({ title: "Offerte erstellt ✓" });
    },
    onError: (e: any) => toast({ title: "Fehler", description: e.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (oid: string) => apiRequest("DELETE", `/api/offerten/${oid}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id, "offerten"] });
      queryClient.invalidateQueries({ queryKey: ["/api/offerten"] });
      toast({ title: "Offerte gelöscht" });
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ oid, status }: { oid: string; status: string }) =>
      apiRequest("PATCH", `/api/offerten/${oid}`, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id, "offerten"] }),
  });

  const [converting, setConverting] = useState<string | null>(null);
  const zuRechnungMutation = useMutation({
    mutationFn: (oid: string) => apiRequest("POST", `/api/offerten/${oid}/zu-rechnung`),
    onSuccess: (_, oid) => {
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id, "offerten"] });
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id, "rechnungen"] });
      setConverting(null);
      toast({ title: "Rechnung erstellt ✓", description: "Offerte wurde als Rechnung übernommen. Sichtbar im Rechnung-Tab." });
    },
    onError: (e: any) => {
      setConverting(null);
      toast({ title: "Fehler", description: e.message, variant: "destructive" });
    },
  });

  const handlePdf = async (oid: string, nr: string) => {
    setPdfLoading(oid);
    try {
      const r = await fetch(`${API_BASE}/api/offerten/${oid}/pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ansprechpersonIntern: auftrag.verantwortlicher || "" }),
      });
      if (!r.ok) { const e = await r.json(); throw new Error(e.message); }
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      openPdfInTab(url, `Offerte_${nr}.pdf`);
      toast({ title: "PDF heruntergeladen", description: `Offerte ${nr} — wird im Browser geöffnet` });
    } catch (e: any) {
      toast({ title: "PDF Fehler", description: e.message, variant: "destructive" });
    } finally { setPdfLoading(null); }
  };

  // menge/einzelpreis bleiben während der Eingabe Rohtext (String) im State — so kann der
  // Nutzer "3." oder "2,5" eintippen, ohne dass das Feld sich sofort selbst korrigiert. Die
  // Live-Anzeige "total" wird trotzdem bei jedem Tastenanschlag mit parseZahl() aktualisiert.
  const updatePos = (i: number, field: keyof OffertePosition, value: any) => {
    setPositionen(prev => {
      const next = [...prev];
      next[i] = { ...next[i], [field]: value };
      if (field === "menge" || field === "einzelpreis") {
        next[i].total = parseZahl(next[i].menge) * parseZahl(next[i].einzelpreis);
      }
      return next;
    });
  };

  const addPos = () => setPositionen(prev => [
    ...prev,
    { nr: prev.length + 1, titel: "", beschreibung: "", menge: 1, einheit: "Stk.", einzelpreis: 0, total: 0 },
  ]);

  const removePos = (i: number) => setPositionen(prev => prev.filter((_, idx) => idx !== i));

  const zwischentotal = positionen.reduce((s, p) => s + Number(p.total || 0), 0);
  const rabattBetrag  = zwischentotal * (rabatt / 100);
  const totalExkl     = zwischentotal - rabattBetrag;
  const mwstBetrag    = totalExkl * (mwstSatz / 100);
  const totalInkl     = totalExkl + mwstBetrag;
  const fmtCHF        = (v: number) => `CHF ${v.toFixed(2)}`;

  // Verhindert das Speichern unbrauchbarer Offerten: Empfänger-Name muss gesetzt sein,
  // und mindestens eine Position braucht einen Titel und einen Preis > 0.
  const gueltigePositionen = positionen.filter(p => p.titel.trim() !== "" && parseZahl(p.einzelpreis) > 0);
  const validierungsFehler = !empfaengerName.trim()
    ? "Bitte einen Empfänger-Namen angeben."
    : gueltigePositionen.length === 0
    ? "Bitte mindestens eine Position mit Titel und Preis > 0 erfassen."
    : null;

  const STATUS_COLORS: Record<string, string> = {
    offen:      "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300",
    angenommen: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300",
    abgelehnt:  "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300",
    abgelaufen: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400",
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">Offerten ({offerten.length})</p>
        {preiseSichtbar && (
          <Button size="sm" onClick={() => setShowForm(!showForm)}
            className="bg-[#6b4c2a] hover:bg-[#5a3e22] text-white">
            <Plus className="w-4 h-4 mr-1" /> Neue Offerte
          </Button>
        )}
      </div>

      {preiseSichtbar && showForm && (
        <Card className="p-4 space-y-4 border-2 border-[#6b4c2a]/30">
          <p className="text-sm font-bold text-[#6b4c2a]">{editOfferte ? `Offerte ${editOfferte.nr} bearbeiten` : "Neue Offerte erstellen"}</p>

          {/* Empfänger */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Anrede</Label>
              <Select value={anrede} onValueChange={setAnrede}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Herr">Herr</SelectItem>
                  <SelectItem value="Frau">Frau</SelectItem>
                  <SelectItem value="Firma">Firma</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Datum</Label>
              <Input type="date" value={datum} onChange={e => setDatum(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Empfänger Name</Label>
              <Input value={empfaengerName} onChange={e => setEmpfaengerName(e.target.value)} placeholder="Max Mustermann" />
            </div>
            <div>
              <Label className="text-xs">Strasse</Label>
              <Input value={empfaengerStr} onChange={e => setEmpfaengerStr(e.target.value)} placeholder="Musterstrasse 1" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label className="text-xs">PLZ Ort</Label>
              <Input value={empfaengerPlz} onChange={e => setEmpfaengerPlz(e.target.value)} placeholder="8000 Zürich" />
            </div>
            <div>
              <Label className="text-xs">Ansprechpartner</Label>
              <Input value={ansprechpartner} onChange={e => setAnsprechpartner(e.target.value)} placeholder="Max Muster" />
            </div>
            <div>
              <Label className="text-xs">Telefon</Label>
              <Input value={telefon} onChange={e => setTelefon(e.target.value)} placeholder="078 907 53 14" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">E-Mail</Label>
              <Input value={email} onChange={e => setEmail(e.target.value)} placeholder="info@kunde.ch" />
            </div>
            <div>
              <Label className="text-xs">Projektbezeichnung (Offerte-Titel)</Label>
              <Input value={projektBeschr} onChange={e => setProjektBeschr(e.target.value)} />
            </div>
          </div>

          {/* Positionen */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <Label className="text-xs font-semibold">Positionen</Label>
              <Button size="sm" variant="outline" onClick={addPos}>
                <Plus className="w-3 h-3 mr-1" /> Position
              </Button>
            </div>
            <div className="space-y-2">
              {positionen.map((pos, i) => (
                <div key={i} className="border rounded-lg p-3 space-y-2 bg-white dark:bg-card">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#6b4c2a]">Pos. {i + 1}</span>
                    {positionen.length > 1 && (
                      <Button size="sm" variant="ghost" className="h-6 w-6 p-0 text-red-500" onClick={() => removePos(i)}>
                        <Trash className="w-3 h-3" />
                      </Button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <Label className="text-xs">Titel (fett im PDF)</Label>
                      <Input value={pos.titel} onChange={e => updatePos(i, "titel", e.target.value)} placeholder="z.B. Badmöbel Unterschrank" />
                    </div>
                    <div>
                      <Label className="text-xs">Einheit</Label>
                      <Select value={pos.einheit} onValueChange={v => updatePos(i, "einheit", v)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {/* Einheit der Position mit aufnehmen (z.B. kg, t, L aus dem
                              Positionen-Tab), sonst bliebe das Feld nach dem Vorladen leer. */}
                          {Array.from(new Set(["Stk.","m","m²","m³","Std.","Psch.","Set", ...(pos.einheit ? [pos.einheit] : [])])).map(u => (
                            <SelectItem key={u} value={u}>{u}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div>
                    <Label className="text-xs">Beschreibung (Details)</Label>
                    <Textarea value={pos.beschreibung} onChange={e => updatePos(i, "beschreibung", e.target.value)}
                      placeholder={"Detaillierte Beschreibung...\nJede neue Zeile = Unterpunkt im PDF\nz.B.:\nWärme gedämmt\nEinbruchsklasse RC2"} rows={4} className="text-sm font-mono" />
                    <p className="text-[10px] text-muted-foreground mt-0.5">↵ Enter = neue Zeile wird als Unterpunkt im PDF dargestellt</p>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <Label className="text-xs">Menge</Label>
                      <Input type="text" inputMode="decimal" value={pos.menge}
                        onChange={e => updatePos(i, "menge", e.target.value)} />
                    </div>
                    <div>
                      <Label className="text-xs">Einzelpreis CHF</Label>
                      <Input type="text" inputMode="decimal" value={pos.einzelpreis}
                        onChange={e => updatePos(i, "einzelpreis", e.target.value)} />
                    </div>
                    <div>
                      <Label className="text-xs">Total CHF</Label>
                      <div className="h-10 flex items-center px-3 rounded-md border bg-muted text-sm font-semibold">
                        {parseZahl(pos.total).toFixed(2)}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Zusammenfassung */}
          <div className="border rounded-lg p-3 bg-muted/30 space-y-1 text-sm">
            <div className="flex justify-between"><span>Zwischentotal</span><span>{fmtCHF(zwischentotal)}</span></div>
            <div className="flex justify-between items-center gap-2">
              <span>Rabatt %</span>
              <Input type="number" value={rabatt} min={0} max={100} step="0.5"
                onChange={e => setRabatt(Number(e.target.value))}
                className="w-20 h-7 text-right text-sm" />
            </div>
            {rabatt > 0 && <div className="flex justify-between text-red-600"><span>Rabatt {rabatt}%</span><span>- {fmtCHF(zwischentotal * rabatt / 100)}</span></div>}
            <div className="flex justify-between font-semibold"><span>Total exkl. MwSt.</span><span>{fmtCHF(totalExkl)}</span></div>
            <div className="flex justify-between text-muted-foreground"><span>MwSt. {mwstSatz.toFixed(1)}%</span><span>{fmtCHF(mwstBetrag)}</span></div>
            <div className="flex justify-between font-bold text-base border-t pt-1"><span>Total inkl. MwSt.</span><span>{fmtCHF(totalInkl)}</span></div>
          </div>

          {/* Einleitungs- und Schlusstext */}
          <div className="space-y-3">
            <div>
              <Label className="text-xs font-semibold text-[#6b4c2a]">Einleitungstext (erscheint im PDF vor den Positionen)</Label>
              <Textarea
                value={introText}
                onChange={e => setIntroText(e.target.value)}
                rows={3}
                className="text-sm mt-1"
                placeholder="Wir bedanken uns für Ihre Anfrage. Gerne unterbreiten wir Ihnen folgendes Angebot:"
              />
            </div>
            <div>
              <Label className="text-xs font-semibold text-[#6b4c2a]">Schlusstext (erscheint im PDF nach dem Fuhrwerk-Bild)</Label>
              <Textarea
                value={schlussText}
                onChange={e => setSchlussText(e.target.value)}
                rows={3}
                className="text-sm mt-1"
                placeholder="Wir würden uns freuen, wenn Sie sich für unser Angebot entscheiden und stehen Ihnen für Rückfragen gerne zur Verfügung."
              />
            </div>
          </div>

          {/* Bedingungen */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label className="text-xs">Liefertermin</Label>
              <Input value={liefertermin} onChange={e => setLiefertermin(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Zahlungsbedingungen</Label>
              <Input value={zahlungsbed} onChange={e => setZahlungsbed(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Gültigkeit</Label>
              <Input value={gueltigkeit} onChange={e => setGueltigkeit(e.target.value)} />
            </div>
          </div>

          {validierungsFehler && (
            <p className="text-xs text-red-600 dark:text-red-400 text-right">{validierungsFehler}</p>
          )}
          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={() => { setShowForm(false); setEditOfferte(null); }}>Abbrechen</Button>
            {editOfferte ? (
              <Button onClick={() => updateMutation.mutate(editOfferte.id)} disabled={updateMutation.isPending || !!validierungsFehler}
                className="bg-[#6b4c2a] hover:bg-[#5a3e22] text-white">
                {updateMutation.isPending ? "Speichern..." : "Änderungen speichern"}
              </Button>
            ) : (
              <Button onClick={() => createMutation.mutate()} disabled={createMutation.isPending || !!validierungsFehler}
                className="bg-[#6b4c2a] hover:bg-[#5a3e22] text-white">
                {createMutation.isPending ? "Speichern..." : "Offerte speichern"}
              </Button>
            )}
          </div>
        </Card>
      )}

      {/* Offerten Liste */}
      {isLoading ? (
        <div className="space-y-2"><Skeleton className="h-20" /><Skeleton className="h-20" /></div>
      ) : offerten.length === 0 ? (
        <div className="text-sm text-muted-foreground text-center py-8">
          Noch keine Offerten für diesen Auftrag.
        </div>
      ) : (
        <div className="space-y-3">
          {offerten.map(o => {
            const pos: OffertePosition[] = Array.isArray(o.positionen) ? o.positionen as OffertePosition[] : [];
            const total = pos.reduce((s, p) => s + Number(p.total || 0), 0);
            const mwst  = (total - total * (Number(o.rabatt_prozent) / 100)) * 0.081;
            const inkl  = (total - total * (Number(o.rabatt_prozent) / 100)) * (1 + 0.081);
            return (
              <Card key={o.id} className="p-4">
                {/* Titel-Zeile IMMER als eigene volle Zeile ueber der Button-Spalte:
                    flex-col (mobil) -> sm:flex-row (Desktop) statt flex-wrap, damit
                    der Umbruch garantiert VOR dem Titel-Text passiert (siehe
                    Offerten.tsx Standalone-Liste fuer denselben Fix). */}
                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-start justify-between gap-3">
                  <div className="min-w-0 w-full sm:w-auto sm:flex-1">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="font-bold text-[#6b4c2a] whitespace-nowrap">Offerte {o.nr}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium whitespace-nowrap ${STATUS_COLORS[o.status] || STATUS_COLORS.offen}`}>
                        {o.status.charAt(0).toUpperCase() + o.status.slice(1)}
                      </span>
                      <span className="text-xs text-muted-foreground whitespace-nowrap">{o.datum}</span>
                    </div>
                    {o.projekt_beschreibung && (
                      <p className="text-sm font-medium truncate">{o.projekt_beschreibung}</p>
                    )}
                    <p className="text-sm text-muted-foreground">
                      <span className="whitespace-nowrap">{o.empfaenger_name}</span> · <span className="whitespace-nowrap">{o.empfaenger_plz_ort}</span>
                    </p>
                    {preiseSichtbar && (
                      <p className="text-sm font-semibold mt-1">
                        Total inkl. MwSt.: <span className="text-[#6b4c2a] whitespace-nowrap">{fmtCHF(inkl)}</span>
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5 shrink-0">
                    {preiseSichtbar && (
                      <>
                        <Button size="sm" variant="outline"
                          onClick={() => handlePdf(o.id, o.nr)}
                          disabled={pdfLoading === o.id}>
                          {pdfLoading === o.id ? "PDF..." : <><Eye className="w-3.5 h-3.5 mr-1" /> PDF</>}
                        </Button>
                        <Button size="sm" variant="outline"
                          className="text-[#6b4c2a] border-[#6b4c2a]/40 hover:bg-[#6b4c2a]/10"
                          onClick={() => openEditForm(o)}>
                          <Pencil className="w-3.5 h-3.5 mr-1" /> Bearbeiten
                        </Button>
                        <Button size="sm" variant="outline"
                          className="text-green-700 border-green-300 hover:bg-green-50"
                          disabled={converting === o.id || o.status === "abgelehnt"}
                          onClick={() => {
                            if (confirm(`Offerte ${o.nr} in eine Rechnung umwandeln?`)) {
                              setConverting(o.id);
                              zuRechnungMutation.mutate(o.id);
                            }
                          }}>
                          {converting === o.id
                            ? "..."
                            : <><ArrowRightLeft className="w-3.5 h-3.5 mr-1" /> Rechnung</>}
                        </Button>
                      </>
                    )}
                    <Select value={o.status} onValueChange={s => statusMutation.mutate({ oid: o.id, status: s })}>
                      <SelectTrigger className="h-8 text-xs w-28">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="offen">Offen</SelectItem>
                        <SelectItem value="angenommen">Angenommen</SelectItem>
                        <SelectItem value="abgelehnt">Abgelehnt</SelectItem>
                        <SelectItem value="abgelaufen">Abgelaufen</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button size="sm" variant="ghost"
                      className="h-8 text-red-500 hover:text-red-700 hover:bg-red-50"
                      onClick={async () => { if (await confirmAction({ title: `Offerte ${o.nr} löschen?`, description: "Die Offerte wird dauerhaft gelöscht." })) deleteMutation.mutate(o.id); }}>
                      <Trash className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <OfferteConfirmDialog />
    </div>
  );
}

// ─── Ort/Maschinenpark Select (inline) ───────────────────────────────────────

function ortLabelD(ort?: string | null, maschine?: string | null): string {
  if (!ort) return "—";
  if (ort === "Werkstatt" && maschine) return `Werkstatt · ${maschine}`;
  return ort;
}

interface StundensatzD { id: string; ort: string; maschinenpark: string | null; satz: number; bezeichnung: string | null; }
interface MitarbeiterD { id: string; vorname: string; nachname: string; stundensatz: number; position?: string; }

// BUG-FIX v27: Satz kommt NUR aus stundensaetze-Tabelle (Einstellungen), NICHT aus Mitarbeiterakte
// Gibt den fixen Stundensatz für Ort/Maschine aus den Einstellungen zurück
function getOrtSatz(saetze: StundensatzD[], ortRoh: string | null | undefined, maschine: string | null | undefined): number {
  if (!ortRoh) return 0;
  const ort = ortRoh === "Fremdmontage" ? "Montage" : ortRoh; // Kosten: Montage-Satz (Fremdmontage-Satz = Verkaufspreis)
  const match = saetze.find((s) => {
    if (ort === "Werkstatt") {
      return s.ort === "Werkstatt" && s.maschinenpark === maschine;
    }
    return s.ort === ort && !s.maschinenpark;
  });
  return match ? Number(match.satz) : 0;
}

// Gesamtsatz = NUR fixer Satz aus Einstellungen (stundensaetze.satz)
// mitarbeiterListe wird nur für das Dropdown gebraucht, NICHT für Kosten
function getGesamtSatz(
  saetze: StundensatzD[],
  _mitarbeiterName: string,
  _mitarbeiterListe: MitarbeiterD[],
  ort: string | null | undefined,
  maschine: string | null | undefined
): number {
  return getOrtSatz(saetze, ort, maschine);
}

function ZeiterfassungTab({
  id,
  offerteBetrag,
  preiseSichtbar,
}: {
  id: string;
  offerteBetrag?: number;
  preiseSichtbar: boolean;
}) {
  const { toast } = useToast();
  // Mitarbeiter aus der Mitarbeiterakte laden (inkl. stundensatz für Nachkalkulation)
  const { data: mitarbeiterListe = [] } = useQuery<MitarbeiterD[]>({
    queryKey: ["/api/mitarbeiter"],
    queryFn: () => apiRequest("GET", "/api/mitarbeiter").then((r) => r.json()),
  });

  const { data: stundensaetze = [] } = useQuery<StundensatzD[]>({
    queryKey: ["/api/stundensaetze"],
    queryFn: () => apiRequest("GET", "/api/stundensaetze").then((r) => r.json()),
  });

  // VK-Stunden für Stundenbudget-Warnung
  const { data: vkConfig } = useQuery<any>({
    queryKey: ["/api/vorkalkulation", id, "config"],
    queryFn: () => apiRequest("GET", `/api/vorkalkulation/${id}/config`).then(r => r.ok ? r.json() : null),
    enabled: !!id,
  });
  const { data: vkStunden = [] } = useQuery<any[]>({
    queryKey: ["/api/vorkalkulation", id, "stunden"],
    queryFn: () => apiRequest("GET", `/api/vorkalkulation/${id}/stunden`).then(r => r.ok ? r.json() : []),
    enabled: !!id,
  });

  // Manuelle NK-Stunden für die NK-Sektion im AuftragDetail
  const { data: nkManuelleStunden = [] } = useQuery<any[]>({
    queryKey: ["/api/nk-stunden-manuell", id],
    queryFn: async () => {
      if (!id) return [];
      const r = await apiRequest("GET", `/api/kalkulation/${id}/nk-stunden-manuell`);
      return r.json();
    },
    enabled: !!id,
  });

  const { data: eintraege = [], isLoading } = useQuery<Zeiteintrag[]>({
    queryKey: ["/api/auftraege", id, "zeit"],
    queryFn: () => apiRequest("GET", `/api/auftraege/${id}/zeit`).then(r => r.json()),
  });

  const delMutation = useMutation({
    mutationFn: (zid: string) => apiRequest("DELETE", `/api/auftraege/${id}/zeit/${zid}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id, "zeit"] });
      queryClient.invalidateQueries({ queryKey: ["/api/zeiteintraege"] });
      queryClient.invalidateQueries({ queryKey: ["/api/zeiteintraege/monatsauswertung"] });
    },
  });

  // Gesamtstunden berechnen
  const totalMin = eintraege.reduce((s, e) => s + (e.dauer_minuten || 0), 0);
  const totalH = Math.floor(totalMin / 60);
  const totalM = totalMin % 60;

  // ── Nachkalkulation ──────────────────────────────────────────────────────────
  // Kosten pro Ort/Maschine
  type NachkKey = string;
  const byOrt: Record<NachkKey, { label: string; minuten: number; kosten: number }> = {};
  const byMa: Record<string, { name: string; minuten: number; kosten: number }> = {};

  // Zeiterfassung-Einträge
  for (const e of eintraege) {
    const gesamtSatz = getGesamtSatz(stundensaetze, e.mitarbeiter || "", mitarbeiterListe, e.ort, e.maschinenpark);
    const kosten = ((e.dauer_minuten || 0) / 60) * gesamtSatz;
    const key = ortLabelD(e.ort, e.maschinenpark);
    if (!byOrt[key]) byOrt[key] = { label: key, minuten: 0, kosten: 0 };
    byOrt[key].minuten += e.dauer_minuten || 0;
    byOrt[key].kosten += kosten;

    const maKey = e.mitarbeiter || "—";
    if (!byMa[maKey]) byMa[maKey] = { name: maKey, minuten: 0, kosten: 0 };
    byMa[maKey].minuten += e.dauer_minuten || 0;
    byMa[maKey].kosten += kosten;
  }

  // Manuelle NK-Stunden hinzurechnen
  for (const nk of nkManuelleStunden) {
    const std = Number(nk.ist_stunden) || 0;
    const satz = Number(nk.stundensatz) || 0;
    const kosten = std * satz;
    const bereich = nk.bereich || "Manuell";
    if (!byOrt[bereich]) byOrt[bereich] = { label: bereich, minuten: 0, kosten: 0 };
    byOrt[bereich].minuten += Math.round(std * 60);
    byOrt[bereich].kosten += kosten;

    const maKey = nk.mitarbeiter_name || "—";
    if (!byMa[maKey]) byMa[maKey] = { name: maKey, minuten: 0, kosten: 0 };
    byMa[maKey].minuten += Math.round(std * 60);
    byMa[maKey].kosten += kosten;
  }

  const totalKosten = Object.values(byOrt).reduce((s, v) => s + v.kosten, 0);
  const offerte = offerteBetrag || 0;
  const differenz = offerte > 0 ? offerte - totalKosten : null;
  const diffPct = offerte > 0 ? ((differenz! / offerte) * 100) : null;

  // Stundenbudget-Warnung
  const vkSollStunden = vkStunden.reduce((s: number, r: any) => s + (Number(r.soll_stunden) || 0), 0);
  const istStundenTotal = totalMin / 60;
  const budgetProzent = vkSollStunden > 0 ? (istStundenTotal / vkSollStunden) * 100 : null;

  return (
    <div className="space-y-4">
      {/* Stundenbudget-Warnung */}
      {vkSollStunden > 0 && budgetProzent !== null && (
        <div className={`rounded-lg border px-4 py-3 flex items-center gap-3 ${
          budgetProzent >= 100
            ? "border-red-300 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300"
            : budgetProzent >= 80
            ? "border-amber-300 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300"
            : "border-green-300 bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-300"
        }`}>
          <AlertTriangle className="h-5 w-5 shrink-0" />
          <div className="flex-1">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">
                Stundenbudget: {istStundenTotal.toFixed(1)}h / {vkSollStunden.toFixed(1)}h ({budgetProzent.toFixed(0)}%)
              </span>
              <span className="text-xs">
                {budgetProzent >= 100 ? "⛔ Überschritten" : budgetProzent >= 80 ? "⚠️ Fast ausgeschöpft" : "✅ Im Budget"}
              </span>
            </div>
            <div className="mt-1.5 h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  budgetProzent >= 100 ? "bg-red-500" : budgetProzent >= 80 ? "bg-amber-500" : "bg-green-500"
                }`}
                style={{ width: `${Math.min(100, budgetProzent)}%` }}
              />
            </div>
          </div>
        </div>
      )}
      {/* Erfassen passiert nur auf der Seite Zeiterfassung (ein Ort statt zwei) */}
      <Card className="p-4 flex items-center justify-between gap-3 flex-wrap">
        <p className="text-sm text-muted-foreground">Zeiten werden auf der Seite Zeiterfassung erfasst (Stempeluhr oder manuell).</p>
        <Link href="/zeiterfassung">
          <Button size="sm" className="bg-[#e8620a] hover:bg-[#cf5509] text-white" data-testid="zeit-zur-zeiterfassung">
            <Clock className="w-4 h-4 mr-1" /> Zeit erfassen
          </Button>
        </Link>
      </Card>

      {/* ── Nachkalkulation ─────────────────────────────────────────────────── */}
      {eintraege.length > 0 && (
        <Card className="p-4 space-y-4">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 shrink-0" style={{ color: "hsl(var(--primary))" }} />
            <p className="text-sm font-semibold">Nachkalkulation</p>
          </div>

          {/* Stunden pro Ort/Maschine */}
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
              {preiseSichtbar ? "Stunden & Kosten nach Ort" : "Stunden nach Ort"}
            </p>
            <div className="space-y-1.5">
              {Object.values(byOrt).map((v) => (
                <div key={v.label} className="flex items-center justify-between gap-2 text-sm rounded-md bg-muted/40 px-3 py-2">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <MapPin className="h-3.5 w-3.5 shrink-0" />{v.label}
                  </span>
                  <span className="font-mono text-xs" style={{ color: "hsl(var(--primary))" }}>
                    {Math.floor(v.minuten / 60)}h {v.minuten % 60}min
                  </span>
                  {preiseSichtbar && (
                    <span className="text-xs font-semibold">
                      {v.kosten > 0 ? `CHF ${v.kosten.toFixed(2)}` : "—"}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Stunden + Kosten pro Mitarbeiter */}
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">Stunden nach Mitarbeiter</p>
            <div className="space-y-1.5">
              {Object.values(byMa).map((v) => (
                <div key={v.name} className="rounded-md bg-muted/40 px-3 py-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{v.name}</span>
                    <span className="font-mono text-xs font-semibold" style={{ color: "hsl(var(--primary))" }}>
                      {Math.floor(v.minuten / 60)}h {v.minuten % 60}min
                    </span>
                  </div>
                  {preiseSichtbar && (
                    <div className="flex items-center justify-between mt-0.5">
                      <span className="text-xs text-muted-foreground">Kosten nach Ort-Satz (Einstellungen)</span>
                      <span className="text-xs text-muted-foreground">
                        {v.kosten > 0 ? `CHF ${v.kosten.toFixed(2)}` : "—"}
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Total + Soll-Ist-Vergleich */}
          {preiseSichtbar && <div className="space-y-2 border-t pt-3">
            <div className="flex items-center justify-between text-sm font-semibold">
              <span>Total Istkosten</span>
              <span style={{ color: "hsl(var(--primary))" }}>CHF {totalKosten.toFixed(2)}</span>
            </div>
            {offerte > 0 && (
              <>
                <div className="flex items-center justify-between text-sm text-muted-foreground">
                  <span>Offerten-Betrag (Soll)</span>
                  <span>CHF {offerte.toFixed(2)}</span>
                </div>
                <div className={`flex items-center justify-between text-sm font-semibold rounded-md px-3 py-2 ${
                  differenz! >= 0
                    ? "bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-300"
                    : "bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300"
                }`}>
                  <span className="flex items-center gap-1.5">
                    {differenz! >= 0
                      ? <TrendingUp className="h-4 w-4" />
                      : <TrendingDown className="h-4 w-4" />}
                    {differenz! >= 0 ? "Marge" : "Überschreitung"}
                  </span>
                  <span>
                    CHF {Math.abs(differenz!).toFixed(2)}
                    {diffPct !== null && (
                      <span className="text-xs ml-1">({Math.abs(diffPct).toFixed(1)}%)</span>
                    )}
                  </span>
                </div>
              </>
            )}
          </div>}
        </Card>
      )}

      {/* Gesamt-Header */}
      {eintraege.length > 0 && (
        <div className="flex items-center justify-between px-1">
          <p className="text-sm font-medium">Erfasste Einträge ({eintraege.length})</p>
          <p className="text-sm font-semibold text-[#e8620a]">
            Gesamt: {totalH}h {totalM}min
          </p>
        </div>
      )}

      {/* Liste */}
      {isLoading ? (
        <div className="space-y-2">{[1,2].map(i => <Skeleton key={i} className="h-16 w-full" />)}</div>
      ) : eintraege.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-6">Noch keine Zeiteinträge.</p>
      ) : (
        <div className="space-y-2">
          {eintraege.map(e => (
            <Card key={e.id} className="p-3 flex items-start justify-between gap-2">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-medium">{e.mitarbeiter}</span>
                  <span className="text-xs text-muted-foreground">{e.datum}</span>
                  <span className="text-xs bg-muted px-2 py-0.5 rounded">
                    {e.start_zeit} – {e.end_zeit}
                  </span>
                  {e.dauer_minuten > 0 && (
                    <span className="text-xs font-semibold text-[#e8620a]">
                      {Math.floor(e.dauer_minuten / 60)}h {e.dauer_minuten % 60}min
                    </span>
                  )}
                  {(e as any).ort && (
                    <span className="text-xs bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300 px-2 py-0.5 rounded border border-blue-200 dark:border-blue-800">
                      <MapPin className="h-3 w-3 inline mr-0.5" />{ortLabelD((e as any).ort, (e as any).maschinenpark)}
                    </span>
                  )}
                </div>
                {e.beschreibung && (
                  <p className="text-xs text-muted-foreground mt-1 truncate">{e.beschreibung}</p>
                )}
              </div>
              <Button
                variant="ghost" size="icon"
                className="h-7 w-7 text-muted-foreground hover:text-destructive shrink-0"
                onClick={() => delMutation.mutate(e.id)}
              >
                <Trash className="w-3.5 h-3.5" />
              </Button>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}


// ── Kommentare Tab ─────────────────────────────────────────────────────────
function KommentareTab({ id }: { id: string }) {
  const { toast } = useToast();
  const [autor, setAutor] = useState("");
  const [text, setText] = useState("");

  const { data: kommentare = [], isLoading } = useQuery<any[]>({
    queryKey: ["/api/auftraege", id, "kommentare"],
    queryFn: async () => {
      const r = await apiRequest("GET", `/api/auftraege/${id}/kommentare`);
      return r.json();
    },
  });

  const addMut = useMutation({
    mutationFn: async () => {
      const r = await apiRequest("POST", `/api/auftraege/${id}/kommentare`, { autor, text });
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id, "kommentare"] });
      setAutor("");
      setText("");
      toast({ title: "Kommentar hinzugefügt" });
    },
    onError: (e: Error) => toast({ title: "Fehler", description: e.message, variant: "destructive" }),
  });

  const delMut = useMutation({
    mutationFn: async (kid: string) => {
      await apiRequest("DELETE", `/api/kommentare/${kid}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id, "kommentare"] });
    },
  });

  return (
    <div className="space-y-4">
      {isLoading ? (
        <Skeleton className="h-24 w-full" />
      ) : kommentare.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-4">Noch keine Kommentare.</p>
      ) : (
        <div className="space-y-3">
          {kommentare.map((k: any) => (
            <div key={k.id} className="flex gap-3 p-3 rounded-lg border bg-muted/20">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs font-semibold">{k.autor}</span>
                  <span className="text-xs text-muted-foreground">
                    {new Date(k.erstellt).toLocaleString("de-CH")}
                  </span>
                </div>
                <p className="text-sm">{k.text}</p>
              </div>
              <button
                onClick={() => delMut.mutate(k.id)}
                className="p-1 rounded hover:bg-red-50 text-muted-foreground hover:text-red-600 shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="border-t pt-3 space-y-2">
        <Input
          placeholder="Ihr Name"
          value={autor}
          onChange={(e) => setAutor(e.target.value)}
          className="text-sm"
        />
        <Textarea
          placeholder="Kommentar eingeben…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
        />
        <Button
          onClick={() => addMut.mutate()}
          disabled={!autor || !text || addMut.isPending}
          size="sm"
          style={{ background: "#e8620a" }}
          className="text-white"
        >
          <Plus className="h-3.5 w-3.5 mr-1" /> Kommentar hinzufügen
        </Button>
      </div>
    </div>
  );
}

// ── Garantien Tab ───────────────────────────────────────────────────────────
function GarantienTab({ id, auftrag }: { id: string; auftrag: any }) {
  const { toast } = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState({ beschreibung: "", ablauf_datum: "", status: "aktiv", notiz: "" });

  const { data: garantien = [], isLoading } = useQuery<any[]>({
    queryKey: ["/api/garantien", id],
    queryFn: async () => {
      const r = await apiRequest("GET", `/api/garantien?auftrag_id=${id}`);
      return r.json();
    },
  });

  const addMut = useMutation({
    mutationFn: async () => {
      const r = await apiRequest("POST", "/api/garantien", { ...form, auftrag_id: id });
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/garantien", id] });
      setDialogOpen(false);
      setForm({ beschreibung: "", ablauf_datum: "", status: "aktiv", notiz: "" });
      toast({ title: "Garantie hinzugefügt" });
    },
    onError: (e: Error) => toast({ title: "Fehler", description: e.message, variant: "destructive" }),
  });

  const delMut = useMutation({
    mutationFn: async (gid: string) => apiRequest("DELETE", `/api/garantien/${gid}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/garantien", id] }),
  });

  const generateAbnahme = async () => {
    try {
      const r = await apiRequest("POST", `/api/auftraege/${id}/abnahme-pdf`);
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      openPdfInTab(url, `Abnahmeprotokoll.pdf`);
    } catch (e: any) {
      toast({ title: "Fehler", description: e.message, variant: "destructive" });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <p className="text-sm font-medium">Garantien ({garantien.length})</p>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={generateAbnahme}>
            <FileText className="h-3.5 w-3.5 mr-1" /> Abnahmeprotokoll PDF
          </Button>
          <Button size="sm" style={{ background: "#e8620a" }} className="text-white" onClick={() => setDialogOpen(true)}>
            <Plus className="h-3.5 w-3.5 mr-1" /> Neue Garantie
          </Button>
        </div>
      </div>

      {isLoading ? (
        <Skeleton className="h-20 w-full" />
      ) : garantien.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-4">Keine Garantien für diesen Auftrag.</p>
      ) : (
        <div className="space-y-2">
          {garantien.map((g: any) => {
            const daysLeft = g.ablauf_datum
              ? Math.ceil((new Date(g.ablauf_datum).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
              : null;
            const isWarning = daysLeft !== null && daysLeft <= 30 && daysLeft >= 0;
            return (
              <div key={g.id} className={cn("rounded border p-3 flex items-start gap-3", isWarning && "border-orange-300 bg-orange-50")}>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-xs">{g.status}</Badge>
                    {isWarning && <span className="text-xs text-orange-700 font-medium">{daysLeft} Tage verbleibend</span>}
                  </div>
                  <p className="text-sm font-medium mt-1">{g.beschreibung}</p>
                  {g.ablauf_datum && <p className="text-xs text-muted-foreground">Ablauf: {g.ablauf_datum}</p>}
                  {g.notiz && <p className="text-xs text-muted-foreground italic">{g.notiz}</p>}
                </div>
                <button onClick={() => delMut.mutate(g.id)} className="p-1 rounded hover:bg-red-50 text-muted-foreground hover:text-red-600">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {dialogOpen && (
        <div className="border rounded-lg p-4 mt-2 bg-muted/20 space-y-3">
          <p className="text-sm font-semibold">Neue Garantie</p>
          <div>
            <Label className="text-xs">Beschreibung *</Label>
            <Input value={form.beschreibung} onChange={(e) => setForm((f) => ({ ...f, beschreibung: e.target.value }))} placeholder="Garantiebeschreibung" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-xs">Ablaufdatum</Label>
              <Input type="date" value={form.ablauf_datum} onChange={(e) => setForm((f) => ({ ...f, ablauf_datum: e.target.value }))} />
            </div>
            <div>
              <Label className="text-xs">Status</Label>
              <Select value={form.status} onValueChange={(v) => setForm((f) => ({ ...f, status: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="aktiv">Aktiv</SelectItem>
                  <SelectItem value="abgelaufen">Abgelaufen</SelectItem>
                  <SelectItem value="abgewickelt">Abgewickelt</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label className="text-xs">Notiz</Label>
            <Input value={form.notiz} onChange={(e) => setForm((f) => ({ ...f, notiz: e.target.value }))} placeholder="Bemerkung…" />
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => addMut.mutate()} disabled={!form.beschreibung || addMut.isPending} style={{ background: "#e8620a" }} className="text-white">
              Speichern
            </Button>
            <Button size="sm" variant="outline" onClick={() => setDialogOpen(false)}>Abbrechen</Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Liefertermine Tab ───────────────────────────────────────────────────────
function LiefertermineTab({ id }: { id: string }) {
  const { toast } = useToast();
  const { confirm: confirmAction, ConfirmDialog: LieferConfirmDialog } = useConfirm();
  const [form, setForm] = useState({ bezeichnung: "", lieferant: "", erwartet_am: "", notiz: "" });
  const [adding, setAdding] = useState(false);

  const { data: termine = [], isLoading } = useQuery<any[]>({
    queryKey: ["/api/liefertermine", id],
    queryFn: () => apiRequest("GET", `/api/liefertermine?auftrag_id=${id}`).then(r => r.json()),
  });

  const addMut = useMutation({
    mutationFn: (d: any) => apiRequest("POST", "/api/liefertermine", { ...d, auftrag_id: id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/liefertermine", id] });
      toast({ title: "Liefertermin gespeichert" });
      setForm({ bezeichnung: "", lieferant: "", erwartet_am: "", notiz: "" });
      setAdding(false);
    },
  });

  const statusMut = useMutation({
    mutationFn: ({ tid, status, geliefert_am }: any) => apiRequest("PUT", `/api/liefertermine/${tid}`, { status, geliefert_am }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/liefertermine", id] }),
  });

  const delMut = useMutation({
    mutationFn: (tid: string) => apiRequest("DELETE", `/api/liefertermine/${tid}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/liefertermine", id] }),
  });

  const STATUS_CFG: Record<string, { label: string; color: string }> = {
    ausstehend: { label: "Ausstehend", color: "bg-blue-100 text-blue-700" },
    verzoegert:  { label: "Verzögert",  color: "bg-red-100 text-red-700" },
    geliefert:   { label: "Geliefert",  color: "bg-green-100 text-green-700" },
  };

  return (
    <div className="space-y-3">
      {isLoading ? <div className="text-sm text-muted-foreground py-4 text-center">Laden...</div> : (
        <>
          {termine.length === 0 && !adding && (
            <p className="text-sm text-muted-foreground text-center py-4">Noch keine Liefertermine erfasst</p>
          )}
          {termine.map(t => {
            const cfg = STATUS_CFG[t.status] || STATUS_CFG.ausstehend;
            return (
              <div key={t.id} className="flex items-start gap-3 p-3 rounded-lg border bg-muted/10">
                <Package className="h-5 w-5 text-muted-foreground mt-0.5 shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-sm">{t.bezeichnung}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${cfg.color}`}>{cfg.label}</span>
                  </div>
                  {t.lieferant && <p className="text-xs text-muted-foreground">{t.lieferant}</p>}
                  {t.erwartet_am && <p className="text-xs text-muted-foreground">Erwartet: {t.erwartet_am}</p>}
                  {t.geliefert_am && <p className="text-xs text-green-600">Geliefert: {t.geliefert_am}</p>}
                  <div className="flex gap-1 mt-2 flex-wrap">
                    {t.status !== "geliefert" && (
                      <Button size="sm" variant="outline" className="h-6 text-xs text-green-600"
                        onClick={() => statusMut.mutate({ tid: t.id, status: "geliefert", geliefert_am: new Date().toISOString().slice(0,10) })}>
                        <CheckCircle2 className="h-3 w-3 mr-1" />Geliefert
                      </Button>
                    )}
                    {t.status === "ausstehend" && (
                      <Button size="sm" variant="outline" className="h-6 text-xs text-red-600"
                        onClick={() => statusMut.mutate({ tid: t.id, status: "verzoegert", geliefert_am: null })}>
                        Verzögert
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" className="h-6 text-xs text-muted-foreground"
                      onClick={async () => { if (await confirmAction()) delMut.mutate(t.id); }}>Löschen</Button>
                  </div>
                </div>
              </div>
            );
          })}
          {adding ? (
            <div className="border rounded-lg p-3 space-y-2 bg-muted/10">
              <Input placeholder="Bezeichnung (z.B. Aluprofil 60x40)" value={form.bezeichnung} onChange={e => setForm(f => ({ ...f, bezeichnung: e.target.value }))} />
              <div className="grid grid-cols-2 gap-2">
                <Input placeholder="Lieferant" value={form.lieferant} onChange={e => setForm(f => ({ ...f, lieferant: e.target.value }))} />
                <Input type="date" value={form.erwartet_am} onChange={e => setForm(f => ({ ...f, erwartet_am: e.target.value }))} />
              </div>
              <Input placeholder="Notiz" value={form.notiz} onChange={e => setForm(f => ({ ...f, notiz: e.target.value }))} />
              <div className="flex gap-2">
                <Button size="sm" style={{ background: "#e8620a" }} className="text-white" disabled={!form.bezeichnung || addMut.isPending}
                  onClick={() => addMut.mutate(form)}>Speichern</Button>
                <Button size="sm" variant="outline" onClick={() => setAdding(false)}>Abbrechen</Button>
              </div>
            </div>
          ) : (
            <Button variant="outline" size="sm" className="gap-1" onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" /> Liefertermin hinzufügen
            </Button>
          )}
        </>
      )}
      <LieferConfirmDialog />
    </div>
  );
}


// ─── Wiederkehrend-Block ─────────────────────────────────────────────────────
function WiederkehrendBlock({ auftragId, interval, naechste, refetch }: {
  auftragId: string;
  interval: string;
  naechste?: string;
  refetch: () => void;
}) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [localInterval, setLocalInterval] = useState(interval);

  const INTERVAL_LABEL: Record<string, string> = {
    monatlich: 'Monatlich',
    quartalsweise: 'Quartalsweise',
    halbjaehrlich: 'Halbjährlich',
    jaehrlich: 'Jährlich',
  };

  const saveInterval = async (val: string) => {
    setSaving(true);
    try {
      await apiRequest('PATCH', `/api/auftraege/${auftragId}`, { wiederkehrend_interval: val || null });
      refetch();
      toast({ title: val ? `Interval gesetzt: ${INTERVAL_LABEL[val] || val}` : 'Interval entfernt' });
    } catch (e) {
      toast({ title: 'Fehler', description: String(e), variant: 'destructive' });
    } finally { setSaving(false); }
  };

  const erstelleFolgeauftrag = async () => {
    if (!localInterval) {
      toast({ title: 'Kein Interval', description: 'Bitte zuerst ein Intervall wählen.', variant: 'destructive' });
      return;
    }
    if (!confirm('Neuen Folge-Auftrag erstellen?')) return;
    try {
      const r = await apiRequest('POST', `/api/auftraege/${auftragId}/wiederholen`);
      const newAuftrag = await r.json();
      if (newAuftrag.message) throw new Error(newAuftrag.message);
      toast({ title: 'Folge-Auftrag erstellt', description: `${newAuftrag.nr} wurde erstellt.` });
      setTimeout(() => { window.location.hash = `/auftraege/${newAuftrag.id}`; window.location.reload(); }, 500);
    } catch (e) {
      toast({ title: 'Fehler', description: String(e), variant: 'destructive' });
    }
  };

  return (
    <div className="w-full mt-4 p-4 rounded-lg border border-blue-200 bg-blue-50 dark:bg-blue-950/20 dark:border-blue-800">
      <div className="flex items-center gap-2 mb-3">
        <RefreshCw className="h-4 w-4 text-blue-700 dark:text-blue-300" />
        <span className="text-sm font-semibold text-blue-800 dark:text-blue-300">Wiederkehrender Auftrag</span>
      </div>
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
        <div className="flex-1">
          <select
            className="w-full border border-blue-200 rounded-md px-3 py-1.5 text-sm bg-white dark:bg-blue-950/30 dark:text-blue-200 dark:border-blue-700"
            value={localInterval}
            disabled={saving}
            onChange={async (e) => {
              setLocalInterval(e.target.value);
              await saveInterval(e.target.value);
            }}
          >
            <option value="">Einmalig (kein Intervall)</option>
            <option value="monatlich">Monatlich</option>
            <option value="quartalsweise">Quartalsweise</option>
            <option value="halbjaehrlich">Halbjährlich</option>
            <option value="jaehrlich">Jährlich</option>
          </select>
          {naechste && (
            <div className="text-xs text-blue-500 mt-1">
              Nächste Fälligkeit: {new Date(naechste).toLocaleDateString('de-CH')}
            </div>
          )}
        </div>
        <Button
          size="sm"
          variant="outline"
          className="border-blue-300 text-blue-700 hover:bg-blue-100 dark:border-blue-600 dark:text-blue-300 whitespace-nowrap"
          onClick={erstelleFolgeauftrag}
          disabled={!localInterval}
          title={!localInterval ? 'Zuerst Intervall wählen' : 'Neuen Folge-Auftrag erstellen'}
        >
          <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
          Folge-Auftrag erstellen
        </Button>
      </div>
    </div>
  );
}

// ─── Kundenportal Tab ─────────────────────────────────────────────────────────
function KundenportalTab({ id }: { id: string }) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [neuerTitel, setNeuerTitel] = useState("");
  const [nachricht, setNachricht] = useState("");
  const [nachrichtGeladen, setNachrichtGeladen] = useState(false);
  const [nachrichtSaving, setNachrichtSaving] = useState(false);
  const [uploadingFor, setUploadingFor] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<string | null>(null);

  const { data: schritte = [], isLoading, refetch } = useQuery<any[]>({
    queryKey: ["/api/auftraege/schritte", id],
    queryFn: () => apiRequest("GET", `/api/auftraege/${id}/schritte`).then(r => r.json()),
  });

  const { data: auftragData } = useQuery<any>({
    queryKey: ["/api/auftraege", id],
    queryFn: () => apiRequest("GET", `/api/auftraege/${id}`).then(r => r.json()),
    staleTime: 30000,
  });

  if (auftragData && !nachrichtGeladen) {
    setNachricht(auftragData.kunden_nachricht || "");
    setNachrichtGeladen(true);
  }

  const total = schritte.length;
  const erledigtCount = schritte.filter((s: any) => s.status === "erledigt").length;
  const fortschritt = total > 0 ? Math.round((erledigtCount / total) * 100) : 0;

  const addSchritt = async () => {
    if (!neuerTitel.trim()) return;
    try {
      await apiRequest("POST", `/api/auftraege/${id}/schritte`, {
        titel: neuerTitel.trim(), status: "offen", reihenfolge: schritte.length
      });
      setNeuerTitel("");
      refetch();
    } catch (e: any) { toast({ title: "Fehler", description: e.message, variant: "destructive" }); }
  };

  const updateStatus = async (schritt: any, newStatus: string) => {
    try {
      await apiRequest("PATCH", `/api/auftraege/${id}/schritte/${schritt.id}`, { status: newStatus });
      refetch();
    } catch (e: any) { toast({ title: "Fehler", description: e.message, variant: "destructive" }); }
  };

  const deleteSchritt = async (schritt: any) => {
    try {
      await apiRequest("DELETE", `/api/auftraege/${id}/schritte/${schritt.id}`);
      refetch();
    } catch (e: any) { toast({ title: "Fehler", description: e.message, variant: "destructive" }); }
  };

  const handleFotoUpload = async (schritt: any, file: File) => {
    setUploadingFor(schritt.id);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      await apiRequest("POST", `/api/auftraege/${id}/schritte/${schritt.id}/fotos`, {
        base64, dateiname: file.name, mimeType: file.type
      });
      refetch();
      toast({ title: "Foto hochgeladen" });
    } catch (e: any) { toast({ title: "Fehler", description: e.message, variant: "destructive" }); }
    finally { setUploadingFor(null); }
  };

  const deleteFoto = async (schritt: any, fotoId: string) => {
    try {
      await apiRequest("DELETE", `/api/auftraege/${id}/schritte/${schritt.id}/fotos/${fotoId}`);
      refetch();
    } catch (e: any) { toast({ title: "Fehler", description: e.message, variant: "destructive" }); }
  };

  const saveNachricht = async () => {
    setNachrichtSaving(true);
    try {
      await apiRequest("PATCH", `/api/auftraege/${id}/kunden-nachricht`, { kunden_nachricht: nachricht });
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id] });
      toast({ title: "Gespeichert", description: "Kunden-Nachricht aktualisiert." });
    } catch (e: any) { toast({ title: "Fehler", description: e.message, variant: "destructive" }); }
    finally { setNachrichtSaving(false); }
  };

  const fmt = (d: string) => d ? new Date(d).toLocaleDateString("de-CH", { day: "2-digit", month: "2-digit", year: "numeric" }) : "";

  const SCHRITT_STATUS: Record<string, { label: string; icon: any; color: string }> = {
    offen:    { label: "Offen",     icon: Circle,      color: "text-gray-400" },
    aktiv:    { label: "In Arbeit", icon: CircleDot,   color: "text-amber-500" },
    erledigt: { label: "Erledigt",  icon: CircleCheck, color: "text-green-500" },
  };

  return (
    <div className="space-y-6">
      {/* Lightbox */}
      {lightbox && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4" onClick={() => setLightbox(null)}>
          <img src={lightbox} className="max-w-full max-h-full rounded-lg shadow-2xl" alt="Foto" />
          <button className="absolute top-4 right-4 text-white text-2xl font-bold" onClick={() => setLightbox(null)}>✕</button>
        </div>
      )}

      {/* Fortschrittsbalken */}
      {total > 0 && (
        <div className="bg-muted/40 rounded-xl p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium">Gesamtfortschritt</span>
            <span className="text-sm font-semibold" style={{ color: "#6b4c2a" }}>{fortschritt}%</span>
          </div>
          <div className="h-2.5 bg-muted rounded-full overflow-hidden">
            <div className="h-full rounded-full transition-all duration-500"
              style={{ width: `${fortschritt}%`, background: "linear-gradient(90deg, #8b6234, #6b4c2a)" }} />
          </div>
          <p className="text-xs text-muted-foreground mt-1.5">{erledigtCount} von {total} Schritten abgeschlossen</p>
        </div>
      )}

      {/* Arbeitsschritte */}
      <div>
        <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
          <GripVertical className="h-4 w-4 text-muted-foreground" />
          Arbeitsschritte
        </h3>
        {isLoading ? (
          <div className="space-y-2">
            <div className="h-10 bg-muted/40 rounded animate-pulse" />
            <div className="h-10 bg-muted/40 rounded animate-pulse" />
          </div>
        ) : schritte.length === 0 ? (
          <p className="text-sm text-muted-foreground py-2">Noch keine Schritte erfasst.</p>
        ) : (
          <div className="space-y-2">
            {schritte.map((s: any) => {
              const cfg = SCHRITT_STATUS[s.status] || SCHRITT_STATUS.offen;
              const Icon = cfg.icon;
              const fotos: any[] = s.fotos || [];
              return (
                <div key={s.id} className="rounded-lg border bg-card group">
                  {/* Schritt-Zeile */}
                  <div className="flex items-center gap-2 p-2.5">
                    <button
                      className={`shrink-0 transition-colors hover:opacity-70 ${cfg.color}`}
                      title="Status wechseln"
                      onClick={() => {
                        const next = s.status === "offen" ? "aktiv" : s.status === "aktiv" ? "erledigt" : "offen";
                        updateStatus(s, next);
                      }}
                    >
                      <Icon className="h-5 w-5" />
                    </button>
                    <div className="flex-1 min-w-0">
                      <span className={`text-sm ${s.status === "erledigt" ? "line-through text-muted-foreground" : ""}`}>{s.titel}</span>
                      {s.erledigt_am && (
                        <span className="ml-2 text-[11px] text-green-600 font-medium">· {fmt(s.erledigt_am)}</span>
                      )}
                    </div>
                    <span className="text-[11px] text-muted-foreground shrink-0">{cfg.label}</span>
                    {/* Foto-Upload Button */}
                    <label
                      className="cursor-pointer p-1 rounded hover:bg-muted transition-colors text-muted-foreground hover:text-[#6b4c2a]"
                      title="Foto hochladen"
                    >
                      {uploadingFor === s.id ? (
                        <div className="w-3.5 h-3.5 border-2 border-[#6b4c2a] border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      <input
                        type="file" accept="image/*" className="hidden"
                        onChange={e => { const f = e.target.files?.[0]; if (f) handleFotoUpload(s, f); e.target.value = ""; }}
                      />
                    </label>
                    <button
                      className="opacity-0 group-hover:opacity-100 transition-opacity text-red-400 hover:text-red-600"
                      onClick={() => deleteSchritt(s)} title="Löschen"
                    >
                      <Trash className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {/* Foto-Thumbnails */}
                  {fotos.length > 0 && (
                    <div className="px-3 pb-2.5 flex flex-wrap gap-1.5">
                      {fotos.map((f: any) => (
                        <div key={f.id} className="relative group/foto">
                          <img
                            src={f.url}
                            alt={f.dateiname}
                            className="w-14 h-14 object-cover rounded-md cursor-pointer border border-gray-200 hover:opacity-90 transition-opacity"
                            onClick={() => setLightbox(f.url)}
                          />
                          <button
                            className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-red-500 text-white rounded-full text-[10px] opacity-0 group-hover/foto:opacity-100 transition-opacity flex items-center justify-center"
                            onClick={() => deleteFoto(s, f.id)}
                          >✕</button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <div className="flex gap-2 mt-3">
          <Input
            placeholder="Neuer Schritt, z.B. 'Holz zuschneiden'..."
            value={neuerTitel}
            onChange={e => setNeuerTitel(e.target.value)}
            onKeyDown={e => e.key === "Enter" && addSchritt()}
            className="h-8 text-sm"
          />
          <Button size="sm" onClick={addSchritt} style={{ background: "#6b4c2a", color: "white" }}>
            <Plus className="h-4 w-4" />
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground mt-1">Klick auf das Symbol wechselt: Offen → In Arbeit → Erledigt · Datum wird automatisch gesetzt</p>
      </div>

      {/* Kunden-Nachricht */}
      <div>
        <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-muted-foreground" />
          Nachricht an den Kunden
        </h3>
        <Textarea
          placeholder="z.B. 'Ihr Auftrag wird planmässig fertig. Lieferung nächste Woche Dienstag.'..."
          value={nachricht}
          onChange={e => setNachricht(e.target.value)}
          rows={3}
          className="text-sm resize-none"
        />
        <div className="flex justify-end mt-2">
          <Button size="sm" onClick={saveNachricht} disabled={nachrichtSaving} style={{ background: "#6b4c2a", color: "white" }}>
            <Save className="h-3.5 w-3.5 mr-1" />
            {nachrichtSaving ? "Speichere..." : "Speichern"}
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground mt-1">Diese Nachricht sieht der Kunde auf seiner Status-Seite.</p>
      </div>
    </div>
  );
}

export default function AuftragDetail({ id }: Props) {
  const [, setLocation] = useLocation();
  const search = useSearch();
  const { toast } = useToast();
  const { hatZugriff } = useAuth();
  const darfPreiseSehen = hatZugriff("auftraege_preise_sichtbar");
  const { confirm: confirmAction, ConfirmDialog: ActionConfirmDialog } = useConfirm();
  const [delOpen, setDelOpen] = useState(false);
  const requestedTab = new URLSearchParams(search).get("tab");
  const [aktiverTab, setAktiverTab] = useState(() => requestedTab === "offerte" ? "offerte" : "verlauf");
  const [offerteVorlage, setOfferteVorlage] = useState<OffertePosition[] | null>(null);

  useEffect(() => {
    if (requestedTab === "offerte") setAktiverTab("offerte");
  }, [requestedTab]);

  const { data, isLoading, refetch } = useQuery<DetailData>({
    queryKey: ["/api/auftraege", id],
  });

  // Offerten für Nachkalkulation laden
  const { data: auftragOfferten = [] } = useQuery<Offerte[]>({
    queryKey: ["/api/auftraege", id, "offerten"],
    queryFn: () => apiRequest("GET", `/api/auftraege/${id}/offerten`).then(r => r.json()),
    enabled: !!id,
  });

  // Letzten / akzeptierten Offerte-Bruttobetrag für Nachkalkulation
  const offerteBetragNK = (() => {
    const sorted = [...auftragOfferten].sort((a, b) => b.datum.localeCompare(a.datum));
    const best = sorted.find(o => o.status === "akzeptiert") || sorted[0];
    if (!best) return undefined;
    const netto = (best.positionen || []).reduce((s, p) => s + Number(p.total || 0), 0);
    const rabatt = Number(best.rabatt_prozent || 0);
    const mwst = Number(best.mwst_prozent || 8.1);
    const total = netto * (1 - rabatt / 100) * (1 + mwst / 100);
    return total;
  })();

  const statusMut = useMutation({
    mutationFn: async (status: Status) => {
      const r = await apiRequest("PATCH", `/api/auftraege/${id}/status`, { status });
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id] });
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      toast({ title: "Status aktualisiert" });
    },
  });

  const delMut = useMutation({
    mutationFn: async () => {
      await apiRequest("DELETE", `/api/auftraege/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      toast({ title: "Auftrag gelöscht" });
      setLocation("/auftraege");
    },
  });

  if (isLoading) {
    return (
      <div className="p-4 md:p-8 space-y-4 max-w-7xl mx-auto">
        <Skeleton className="h-20" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="p-4 md:p-8">
        <p className="text-muted-foreground">Auftrag nicht gefunden.</p>
        <Link href="/auftraege">
          <a className="text-primary text-sm">Zurück zur Liste</a>
        </Link>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-8 max-w-7xl mx-auto">
      <div className="mb-6">
        <Link href="/auftraege">
          <a className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-3">
            <ArrowLeft className="h-3 w-3" />
            Zurück zur Liste
          </a>
        </Link>
        <div className="flex flex-col sm:flex-row items-start sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="font-mono text-xs bg-background/80 backdrop-blur-sm rounded px-1 text-muted-foreground">{data.nr}</span>
              <Badge variant="outline" className={cn(STATUS_BADGE[data.status], "bg-background/80 backdrop-blur-sm")}>
                {STATUS_LABEL[data.status]}
              </Badge>
              <Badge variant="outline" className={cn(PRIO_BADGE[data.prioritaet], "bg-background/80 backdrop-blur-sm")}>
                {data.prioritaet}
              </Badge>
            </div>
            <h1 className="text-xl font-bold bg-background/80 backdrop-blur-sm rounded px-1" style={{ fontFamily: "var(--font-display)" }}>
              {data.titel}
            </h1>
            <p className="text-sm text-muted-foreground mt-1 bg-background/80 backdrop-blur-sm rounded px-1">{data.kunde}</p>
          </div>
          <div className="flex gap-2 flex-wrap w-full sm:w-auto justify-start">
            <Button
              variant="outline"
              className="bg-background/80 backdrop-blur-sm border border-border"
              onClick={async () => {
                try {
                  const r = await apiRequest("POST", `/api/auftraege/${id}/lieferschein-pdf`, { ansprechpersonIntern: data.verantwortlicher || "" });
                  const blob = await r.blob();
                  const url = URL.createObjectURL(blob);
                  openPdfInTab(url, `Lieferschein_${data.nr}.pdf`);
                } catch (e: any) {
                  toast({ title: "Fehler", description: e.message, variant: "destructive" });
                }
              }}
            >
              <Truck className="h-4 w-4 mr-1" />
              Lieferschein
            </Button>
            {darfPreiseSehen && (
              <Button
                variant="outline"
                className="bg-background/80 backdrop-blur-sm border border-border"
                onClick={async () => {
                  try {
                    const r = await apiRequest("POST", `/api/auftraege/${id}/auftragsbestaetigung-pdf`, { ansprechpersonIntern: data.verantwortlicher || "" });
                    const blob = await r.blob();
                    const url = URL.createObjectURL(blob);
                    openPdfInTab(url, `Auftragsbestaetigung_${data.nr}.pdf`);
                  } catch (e: any) {
                    toast({ title: "Fehler", description: e.message, variant: "destructive" });
                  }
                }}
              >
                <FileCheck className="h-4 w-4 mr-1" />
                Auftragsbestätigung
              </Button>
            )}
            {darfPreiseSehen && (
              <>
                <Link href={`/vorkalkulation/${id}`}>
                  <a>
                    <Button variant="outline" data-testid="button-vorkalkulation" className="bg-background/80 backdrop-blur-sm border border-border" style={{ color: "#1a3a6b" }}>
                      <Calculator className="h-4 w-4 mr-1" />
                      Vorkalkulation
                    </Button>
                  </a>
                </Link>
                <Link href={`/nachkalkulation/${id}`}>
                  <a>
                    <Button variant="outline" data-testid="button-nachkalkulation" className="bg-background/80 backdrop-blur-sm border border-border" style={{ color: "#e8620a" }}>
                      <BarChart3 className="h-4 w-4 mr-1" />
                      Nachkalkulation
                    </Button>
                  </a>
                </Link>
              </>
            )}
            <Link href={`/auftraege/${id}/bearbeiten`}>
              <a>
                <Button variant="outline" data-testid="button-edit" className="bg-background/80 backdrop-blur-sm border border-border">
                  <Pencil className="h-4 w-4 mr-1" />
                  Bearbeiten
                </Button>
              </a>
            </Link>
            <Button
              variant="outline"
              data-testid="button-delete"
              onClick={() => setDelOpen(true)}
              className="text-destructive hover:text-destructive bg-background/80 backdrop-blur-sm border border-border"
            >
              <Trash2 className="h-4 w-4 mr-1" />
              Löschen
            </Button>
            {/* Wiederkehrender Auftrag — immer sichtbar */}
            <WiederkehrendBlock auftragId={id} interval={(data as any).wiederkehrend_interval || ''} naechste={(data as any).naechste_faelligkeit} refetch={refetch} />
            {/* Projektstatus-Link */}
            {data.public_token ? (
              <div className="flex gap-1">
                <Button variant="outline" size="icon" title="Link kopieren" className="bg-background/80 backdrop-blur-sm border border-border"
                  onClick={() => {
                    const url = `${window.location.origin}/#/projekt/${data.public_token}`;
                    navigator.clipboard.writeText(url);
                    toast({ title: "Link kopiert!", description: "Kundenstatus-Link in Zwischenablage" });
                  }}>
                  <Copy className="h-4 w-4" />
                </Button>
                <Button variant="outline" size="icon" title="Link deaktivieren" className="text-red-600 bg-background/80 backdrop-blur-sm border border-border"
                  onClick={async () => {
                    await apiRequest("DELETE", `/api/auftraege/${id}/generate-token`);
                    queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id] });
                    toast({ title: "Link deaktiviert" });
                  }}>
                  <Link2Off className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <Button variant="outline" title="Kundenstatus-Link generieren" className="bg-background/80 backdrop-blur-sm border border-border"
                onClick={async () => {
                  const r = await apiRequest("POST", `/api/auftraege/${id}/generate-token`);
                  const d = await r.json();
                  queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id] });
                  const url = `${window.location.origin}/#/projekt/${d.token}`;
                  navigator.clipboard.writeText(url);
                  toast({ title: "Kunden-Link generiert!", description: "Link in Zwischenablage kopiert" });
                }}>
                <Link2 className="h-4 w-4 mr-1" /> Kundenlink
              </Button>
            )}
          </div>
        </div>
      </div>

      <Card className="p-5 mb-6 bg-card">
        <h2 className="font-semibold mb-3 text-sm uppercase tracking-wide text-muted-foreground">
          Status-Pipeline
        </h2>
        <StatusPipeline
          current={data.status}
          onChange={(s) => statusMut.mutate(s)}
          disabled={statusMut.isPending}
        />
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 md:gap-6">
        <div className="space-y-4">
          <Card className="p-5 bg-card">
            <h3 className="font-semibold mb-3 text-sm uppercase tracking-wide text-muted-foreground">
              Kunde
            </h3>
            <div className="text-sm space-y-2">
              <div className="font-medium">{data.kunde}</div>
              {data.kunde_adresse && (
                <div className="text-muted-foreground whitespace-pre-wrap">
                  {data.kunde_adresse}
                </div>
              )}
              {data.kunde_email && (
                <div>
                  <a href={`mailto:${data.kunde_email}`} className="text-primary hover:underline">
                    {data.kunde_email}
                  </a>
                </div>
              )}
              {data.kunde_telefon && (
                <div className="text-muted-foreground">{data.kunde_telefon}</div>
              )}
            </div>
          </Card>

          <Card className="p-5 bg-card">
            <h3 className="font-semibold mb-3 text-sm uppercase tracking-wide text-muted-foreground">
              Details
            </h3>
            <dl className="text-sm space-y-2">
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Kategorie</dt>
                <dd className="font-medium">{data.kategorie || "—"}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Verantwortlich</dt>
                <dd className="font-medium">{data.verantwortlicher || "—"}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Start</dt>
                <dd className="font-medium">{formatDate(data.start_datum)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Ende</dt>
                <dd className="font-medium">{formatDate(data.end_datum)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Erstellt</dt>
                <dd className="font-medium">{formatDate(data.erstellt)}</dd>
              </div>
            </dl>
            {data.beschreibung && (
              <div className="mt-4 pt-4 border-t">
                <div className="text-xs uppercase tracking-wide text-muted-foreground mb-1">
                  Beschreibung
                </div>
                <p className="text-sm whitespace-pre-wrap">{data.beschreibung}</p>
              </div>
            )}
          </Card>

          {darfPreiseSehen && (
            <Card className="p-5 bg-card">
              <h3 className="font-semibold mb-3 text-sm uppercase tracking-wide text-muted-foreground">
                Finanzen
              </h3>
              <dl className="text-sm space-y-2">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Angebot</dt>
                  <dd className="font-semibold tabular-nums">
                    {formatCHF(data.angebots_betrag, data.waehrung)}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Rechnung</dt>
                  <dd className="font-semibold tabular-nums">
                    {formatCHF(data.rechnungs_betrag, data.waehrung)}
                  </dd>
                </div>
                {Number(data.angebots_betrag) > 0 && Number(data.rechnungs_betrag) > 0 && (
                  <div className="flex justify-between gap-2 pt-2 border-t">
                    <dt className="text-muted-foreground">Differenz (Rechnung − Angebot)</dt>
                    <dd className={`font-semibold tabular-nums ${Number(data.rechnungs_betrag) - Number(data.angebots_betrag) >= 0 ? "text-green-600" : "text-red-600"}`}>
                      {Number(data.rechnungs_betrag) - Number(data.angebots_betrag) >= 0 ? "+" : ""}
                      {formatCHF(Number(data.rechnungs_betrag) - Number(data.angebots_betrag), data.waehrung)}
                    </dd>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Währung</dt>
                  <dd className="font-medium">{data.waehrung}</dd>
                </div>
              </dl>
            </Card>
          )}
        </div>

        <div className="lg:col-span-2">
          <Card className="p-5 bg-card">
            <Tabs value={aktiverTab} onValueChange={setAktiverTab}>
              <TabsList className="grid grid-cols-4 sm:flex sm:flex-wrap gap-1 h-auto p-1 w-full">
                <TabsTrigger value="verlauf" data-testid="tab-verlauf" className="flex flex-col sm:flex-row items-center gap-1 text-xs p-2 sm:px-3 sm:py-1.5 h-auto">
                  Verlauf
                </TabsTrigger>
                <TabsTrigger value="notizen" data-testid="tab-notizen" className="flex flex-col sm:flex-row items-center gap-1 text-xs p-2 sm:px-3 sm:py-1.5 h-auto">
                  Notizen
                </TabsTrigger>
                <TabsTrigger value="dokumente" data-testid="tab-dokumente" className="flex flex-col sm:flex-row items-center gap-1 text-xs p-2 sm:px-3 sm:py-1.5 h-auto">
                  <span className="hidden sm:inline">Pläne &amp; Dokumente</span>
                  <span className="sm:hidden">Dokumente</span>
                </TabsTrigger>
                <TabsTrigger value="rechnung" data-testid="tab-rechnung" className="flex flex-col sm:flex-row items-center gap-1 text-xs p-2 sm:px-3 sm:py-1.5 h-auto">
                  Rechnung
                </TabsTrigger>
                <TabsTrigger value="zeit" data-testid="tab-zeit" className="flex flex-col sm:flex-row items-center gap-1 text-xs p-2 sm:px-3 sm:py-1.5 h-auto">
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden sm:inline">Zeiterfassung</span>
                  <span className="sm:hidden">Zeit</span>
                </TabsTrigger>
                <TabsTrigger value="offerte" data-testid="tab-offerte" className="flex flex-col sm:flex-row items-center gap-1 text-xs p-2 sm:px-3 sm:py-1.5 h-auto">
                  Offerte
                </TabsTrigger>
                <TabsTrigger value="positionen" data-testid="tab-positionen" className="flex flex-col sm:flex-row items-center gap-1 text-xs p-2 sm:px-3 sm:py-1.5 h-auto">
                  <Package className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden sm:inline">Positionen</span>
                  <span className="sm:hidden">Pos.</span>
                </TabsTrigger>
                <TabsTrigger value="kommentare" data-testid="tab-kommentare" className="flex flex-col sm:flex-row items-center gap-1 text-xs p-2 sm:px-3 sm:py-1.5 h-auto">
                  <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden sm:inline">Kommentare</span>
                  <span className="sm:hidden">Chat</span>
                </TabsTrigger>
                <TabsTrigger value="garantien" data-testid="tab-garantien" className="flex flex-col sm:flex-row items-center gap-1 text-xs p-2 sm:px-3 sm:py-1.5 h-auto">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden sm:inline">Garantien</span>
                  <span className="sm:hidden">Garantie</span>
                </TabsTrigger>
                <TabsTrigger value="liefertermine" data-testid="tab-liefertermine" className="flex flex-col sm:flex-row items-center gap-1 text-xs p-2 sm:px-3 sm:py-1.5 h-auto">
                  <Package className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden sm:inline">Liefertermine</span>
                  <span className="sm:hidden">Lieferung</span>
                </TabsTrigger>
                <TabsTrigger value="kundenportal" data-testid="tab-kundenportal" className="flex flex-col sm:flex-row items-center gap-1 text-xs p-2 sm:px-3 sm:py-1.5 h-auto">
                  <Users className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden sm:inline">Kundenportal</span>
                  <span className="sm:hidden">Kunde</span>
                </TabsTrigger>
              </TabsList>

              <TabsContent value="verlauf" className="mt-4">
                {data.verlauf.length === 0 ? (
                  <div className="text-sm text-muted-foreground py-4 text-center">
                    Noch kein Verlauf.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {data.verlauf.map((v) => (
                      <div key={v.id} className="flex gap-3" data-testid={`verlauf-${v.id}`}>
                        <div className="w-2 h-2 rounded-full bg-primary mt-2 shrink-0" />
                        <div className="flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge variant="outline" className={cn(STATUS_BADGE[v.status])}>
                              {STATUS_LABEL[v.status]}
                            </Badge>
                            <span className="text-xs text-muted-foreground">
                              {formatDateTime(v.datum)}
                            </span>
                            {v.von && (
                              <span className="text-xs text-muted-foreground">· {v.von}</span>
                            )}
                          </div>
                          {v.kommentar && (
                            <p className="text-sm mt-1 text-muted-foreground">{v.kommentar}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </TabsContent>

              <TabsContent value="notizen" className="mt-4">
                <NotizenTab id={id} notizen={data.notizen} />
              </TabsContent>

              <TabsContent value="dokumente" className="mt-4">
                <DokumenteTab id={id} dokumente={data.dokumente} />
              </TabsContent>

              <TabsContent value="rechnung" className="mt-4">
                <RechnungenTab id={id} auftrag={data} preiseSichtbar={darfPreiseSehen} />
              </TabsContent>

              <TabsContent value="zeit" className="mt-4">
                <ZeiterfassungTab id={id} offerteBetrag={offerteBetragNK} preiseSichtbar={darfPreiseSehen} />
              </TabsContent>

              <TabsContent value="offerte" className="mt-4">
                <OffertenTab
                  id={id}
                  auftrag={data}
                  vorlage={darfPreiseSehen ? offerteVorlage : null}
                  onVorlageUebernommen={() => setOfferteVorlage(null)}
                  preiseSichtbar={darfPreiseSehen}
                />
              </TabsContent>
              <TabsContent value="positionen" className="mt-4">
                <PositionenTab
                  auftragId={data.id}
                  preiseSichtbar={darfPreiseSehen}
                  onOfferteErstellen={darfPreiseSehen ? (pos) => { setOfferteVorlage(pos); setAktiverTab("offerte"); } : undefined}
                />
              </TabsContent>

              <TabsContent value="kommentare" className="mt-4">
                <KommentareTab id={id} />
              </TabsContent>
              <TabsContent value="garantien" className="mt-4">
                <GarantienTab id={id} auftrag={data} />
              </TabsContent>
              <TabsContent value="liefertermine" className="mt-4">
                <LiefertermineTab id={id} />
              </TabsContent>
              <TabsContent value="kundenportal" className="mt-4">
                <KundenportalTab id={id} />
              </TabsContent>
            </Tabs>
          </Card>
        </div>
      </div>

      <AlertDialog open={delOpen} onOpenChange={setDelOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Auftrag löschen?</AlertDialogTitle>
            <AlertDialogDescription>
              {data.nr} — {data.titel}. Alle zugehörigen Notizen, Dokumente und Rechnungen werden
              ebenfalls gelöscht.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction
              data-testid="button-confirm-delete"
              onClick={() => delMut.mutate()}
              className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
            >
              Löschen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <ActionConfirmDialog />
    </div>
  );
}
