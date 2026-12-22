import { useEffect, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation, Link } from "wouter";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ArrowLeft, Save, ChevronsUpDown, Check, UserPlus } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatCHF } from "@/lib/format";
import type { Auftrag, Status, Prioritaet, AngebotsTyp } from "@shared/schema";
import {
  STATUS_LABEL,
  STATUS_ORDER,
  PRIORITAETEN,
} from "@shared/schema";
import { FileSpreadsheet, Coins } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth";

interface Props {
  id?: string;
}

interface Kunde {
  id: string;
  firma: string;
  anrede?: string | null;
  vorname: string;
  nachname: string;
  email: string;
  telefon: string;
  adresse: string;
  plz: string;
  ort: string;
}

interface AuftragKategorie {
  id: string;
  name: string;
  reihenfolge: number;
}

// "Privat" im Feld Firma bedeutet: Privatkunde, keine Firma
const istFirma = (firma?: string | null) => !!firma && firma.trim() !== "" && firma.trim().toLowerCase() !== "privat";

const empty = {
  titel: "",
  kunde: "",
  kunde_adresse: "",
  kunde_email: "",
  kunde_telefon: "",
  beschreibung: "",
  status: "anfrage" as Status,
  prioritaet: "normal" as Prioritaet,
  kategorie: "",
  start_datum: "",
  end_datum: "",
  angebots_typ: "detailliert" as AngebotsTyp,
  angebots_betrag: "",
  waehrung: "CHF",
  verantwortlicher: "",
  firma_nr: 1 as number,
  wiederkehrend_interval: null as string | null,
};

export default function AuftragForm({ id }: Props) {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { hatZugriff } = useAuth();
  const darfPreiseSehen = hatZugriff("auftraege_preise_sichtbar");
  const editing = !!id;
  const [form, setForm] = useState({ ...empty });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [kundePopoverOpen, setKundePopoverOpen] = useState(false);

  const { data: existing, isLoading } = useQuery<Auftrag>({
    queryKey: ["/api/auftraege", id],
    enabled: editing,
  });

  const { data: kunden = [] } = useQuery<Kunde[]>({
    queryKey: ["/api/kunden"],
    queryFn: () => apiRequest("GET", "/api/kunden").then((r) => r.json()),
  });

  const { data: kategorien = [] } = useQuery<AuftragKategorie[]>({
    queryKey: ["/api/auftrag-kategorien"],
    queryFn: () => apiRequest("GET", "/api/auftrag-kategorien").then((r) => r.json()),
  });

  // Zweite Rechnungsfirma: Auswahl erscheint nur, wenn sie in den Einstellungen eingetragen ist.
  const { data: einstellungenListe = [] } = useQuery<{ schluessel: string; wert: string }[]>({
    queryKey: ["/api/einstellungen"],
    queryFn: () => apiRequest("GET", "/api/einstellungen").then((r) => r.json()),
    staleTime: 60_000,
  });
  const einst = (k: string) => einstellungenListe.find((e) => e.schluessel === k)?.wert?.trim() || "";
  const firma1Name = einst("firmenname") || "Hauptfirma";
  const firma2Name = einst("firma2_firmenname");

  // Hat der Auftrag schon eine Rechnung, ist die Firma gesperrt (sonst würde die Rechnung mit anderer UID/IBAN gedruckt).
  const { data: auftragRechnungen = [] } = useQuery<any[]>({
    queryKey: ["/api/auftraege", id, "rechnungen"],
    queryFn: () => apiRequest("GET", `/api/auftraege/${id}/rechnungen`).then((r) => r.json()),
    enabled: editing,
  });
  const firmaGesperrt = editing && auftragRechnungen.length > 0;

  useEffect(() => {
    if (existing) {
      setForm({
        titel: existing.titel || "",
        kunde: existing.kunde || "",
        kunde_adresse: existing.kunde_adresse || "",
        kunde_email: existing.kunde_email || "",
        kunde_telefon: existing.kunde_telefon || "",
        beschreibung: existing.beschreibung || "",
        status: existing.status,
        prioritaet: existing.prioritaet,
        kategorie: existing.kategorie || "",
        start_datum: existing.start_datum?.slice(0, 10) || "",
        end_datum: existing.end_datum?.slice(0, 10) || "",
        angebots_typ: darfPreiseSehen ? (existing.angebots_typ as AngebotsTyp) || "detailliert" : "detailliert",
        angebots_betrag: darfPreiseSehen && existing.angebots_betrag != null ? String(existing.angebots_betrag) : "",
        waehrung: darfPreiseSehen ? existing.waehrung || "CHF" : "CHF",
        verantwortlicher: existing.verantwortlicher || "",
        firma_nr: Number(existing.firma_nr) === 2 ? 2 : 1,
        wiederkehrend_interval: (existing as any).wiederkehrend_interval || null,
      });
    }
  }, [existing, darfPreiseSehen]);

  // Bestehenden Kunden auswählen → Felder befüllen
  const selectKunde = (k: Kunde) => {
    const adressteile = [k.adresse, k.plz && k.ort ? `${k.plz} ${k.ort}` : k.ort].filter(Boolean);
    setForm((f) => ({
      ...f,
      kunde: istFirma(k.firma)
        ? k.firma
        : [k.vorname, k.nachname].filter(Boolean).join(" "),
      kunde_adresse: adressteile.join("\n"),
      kunde_email: k.email || f.kunde_email,
      kunde_telefon: k.telefon || f.kunde_telefon,
    }));
    setKundePopoverOpen(false);
  };

  // Ansprechperson der Firma (steht im Kunden, nicht im Auftrag) — nur zur Anzeige.
  const normName = (t: unknown) => String(t ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  const ansprechKunde = form.kunde.trim()
    ? kunden.find((k) => istFirma(k.firma) && normName(k.firma) === normName(form.kunde))
    : undefined;
  const ansprechBegruessung = !ansprechKunde ? "" : (() => {
    const nach = String(ansprechKunde.nachname || "").trim();
    if (nach && /^herr/i.test(String(ansprechKunde.anrede || ""))) return `Sehr geehrter Herr ${nach}`;
    if (nach && /^frau/i.test(String(ansprechKunde.anrede || ""))) return `Sehr geehrte Frau ${nach}`;
    return "Sehr geehrte Damen und Herren";
  })();

  const mut = useMutation({
    mutationFn: async () => {
      const errs: Record<string, string> = {};
      if (!form.titel.trim()) errs.titel = "Titel ist erforderlich";
      if (!form.kunde.trim()) errs.kunde = "Kunde ist erforderlich";
      setErrors(errs);
      if (Object.keys(errs).length) throw new Error("Bitte Pflichtfelder ausfüllen");

      const { angebots_betrag: _angebotsBetrag, angebots_typ: _angebotsTyp, waehrung: _waehrung, ...auftragOhnePreise } = form;
      const payload = darfPreiseSehen ? form : auftragOhnePreise;
      const res = editing
        ? await apiRequest("PATCH", `/api/auftraege/${id}`, payload)
        : await apiRequest("POST", "/api/auftraege", payload);
      const data = await res.json();

      // Auto-Sync: Kunde im Kundenzentrum anlegen/aktualisieren
      // NUR beim Erstellen, NICHT beim Bearbeiten (verhindert Duplikate)
      if (!editing && form.kunde.trim()) {
        apiRequest("POST", "/api/kunden/sync-from-auftrag", {
          kunde: form.kunde,
          kunde_adresse: form.kunde_adresse,
          kunde_email: form.kunde_email,
          kunde_telefon: form.kunde_telefon,
        }).catch(() => {}); // Nicht blockieren falls Sync fehlschlägt
      }

      return data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/auftraege"] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/kunden"] });
      if (editing) queryClient.invalidateQueries({ queryKey: ["/api/auftraege", id] });
      toast({
        title: editing ? "Auftrag aktualisiert" : "Auftrag erstellt",
        description: darfPreiseSehen && data?.angebots_betrag_aus_offerte
          ? "Der Angebotsbetrag stammt aus der Offerte und wurde deshalb nicht überschrieben."
          : undefined,
      });
      setLocation(`/auftraege/${data.id || id}`);
    },
    onError: (e: Error) => {
      toast({ title: "Fehler", description: e.message, variant: "destructive" });
    },
  });

  if (editing && isLoading) {
    return <div className="p-8">Lädt…</div>;
  }

  const setField = (k: string, v: any) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <div className="p-4 md:p-8 max-w-4xl mx-auto">
      <div className="mb-6 flex items-center gap-3">
        <Link href={editing ? `/auftraege/${id}` : "/auftraege"}>
          <a>
            <Button size="icon" variant="ghost">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </a>
        </Link>
        <h1 className="text-xl font-bold" style={{ fontFamily: "var(--font-display)" }}>
          {editing ? "Auftrag bearbeiten" : "Neuer Auftrag"}
        </h1>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          mut.mutate();
        }}
        className="space-y-6"
      >
        {/* Auftragsdaten */}
        <Card className="p-6 bg-card">
          <h2 className="font-semibold mb-4" style={{ fontFamily: "var(--font-display)" }}>
            Auftragsdaten
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <Label htmlFor="titel">Titel *</Label>
              <Input
                id="titel"
                data-testid="input-titel"
                value={form.titel}
                onChange={(e) => setField("titel", e.target.value)}
                className="mt-1"
              />
              {errors.titel && <p className="text-sm text-destructive mt-1">{errors.titel}</p>}
            </div>
            <div>
              <Label>Status</Label>
              <Select value={form.status} onValueChange={(v) => setField("status", v)}>
                <SelectTrigger data-testid="select-status" className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {STATUS_ORDER.concat(["storniert"] as Status[]).map((s) => (
                    <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Priorität</Label>
              <Select value={form.prioritaet} onValueChange={(v) => setField("prioritaet", v)}>
                <SelectTrigger data-testid="select-prio" className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PRIORITAETEN.map((p) => (
                    <SelectItem key={p} value={p}>{p}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium">Wiederkehrend</label>
              <select
                className="mt-1 w-full border rounded-md px-3 py-2 text-sm bg-background"
                value={form.wiederkehrend_interval || ""}
                onChange={(e) => setForm({ ...form, wiederkehrend_interval: e.target.value || null })}
              >
                <option value="">Einmalig (kein Intervall)</option>
                <option value="monatlich">Monatlich</option>
                <option value="quartalsweise">Quartalsweise</option>
                <option value="halbjaehrlich">Halbjährlich</option>
                <option value="jaehrlich">Jährlich</option>
              </select>
              <p className="text-xs text-muted-foreground mt-1">Für Wartungsverträge, Jahresservice etc.</p>
            </div>
            {kategorien.length > 0 && (
              <div>
                <Label>Kategorie</Label>
                <Select
                  value={form.kategorie || "none"}
                  onValueChange={(v) => setField("kategorie", v === "none" ? "" : v)}
                >
                  <SelectTrigger data-testid="select-kategorie" className="mt-1">
                    <SelectValue placeholder="Wählen…" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">—</SelectItem>
                    {kategorien.map((k) => (
                      <SelectItem key={k.id} value={k.name}>{k.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div>
              <Label>Verantwortlicher</Label>
              <MitarbeiterSelect
                value={form.verantwortlicher}
                onChange={(v) => setField("verantwortlicher", v)}
              />
            </div>
            {(firma2Name || form.firma_nr === 2) && (
              <div>
                <Label>Rechnung stellt</Label>
                <Select
                  value={String(form.firma_nr)}
                  onValueChange={(v) => setField("firma_nr", Number(v) === 2 ? 2 : 1)}
                  disabled={firmaGesperrt}
                >
                  <SelectTrigger data-testid="select-firma-nr" className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">{firma1Name}</SelectItem>
                    <SelectItem value="2">{firma2Name || "Zweite Firma (in den Einstellungen eintragen)"}</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground mt-1">
                  {firmaGesperrt
                    ? "Es gibt schon eine Rechnung. Die Firma kann nicht mehr geändert werden."
                    : "Bestimmt Firmenname, UID, IBAN und QR-Zahlteil auf allen Dokumenten dieses Auftrags."}
                </p>
              </div>
            )}
            <div>
              <Label htmlFor="start_datum">Startdatum</Label>
              <Input id="start_datum" type="date" data-testid="input-start-datum" value={form.start_datum} onChange={(e) => setField("start_datum", e.target.value)} className="mt-1" />
            </div>
            <div>
              <Label htmlFor="end_datum">Enddatum</Label>
              <Input id="end_datum" type="date" data-testid="input-end-datum" value={form.end_datum} onChange={(e) => setField("end_datum", e.target.value)} className="mt-1" />
            </div>
            <div className="md:col-span-2">
              <Label htmlFor="beschreibung">Beschreibung</Label>
              <Textarea id="beschreibung" data-testid="input-beschreibung" value={form.beschreibung} onChange={(e) => setField("beschreibung", e.target.value)} rows={4} className="mt-1" />
            </div>
          </div>
        </Card>

        {/* Kundendaten */}
        <Card className="p-6 bg-card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold" style={{ fontFamily: "var(--font-display)" }}>
              Kundendaten
            </h2>
            {/* Bestehenden Kunden auswählen */}
            {kunden.length > 0 && (
              <Popover open={kundePopoverOpen} onOpenChange={setKundePopoverOpen}>
                <PopoverTrigger asChild>
                  <Button type="button" variant="outline" size="sm" className="gap-1.5 text-xs">
                    <UserPlus className="h-3.5 w-3.5" />
                    Bestehenden Kunden wählen
                    <ChevronsUpDown className="h-3 w-3 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-80 p-0" align="end">
                  <Command>
                    <CommandInput placeholder="Suche nach Name, Firma…" />
                    <CommandEmpty>Kein Kunde gefunden.</CommandEmpty>
                    <CommandGroup className="max-h-60 overflow-y-auto">
                      {kunden.map((k) => {
                        const label = istFirma(k.firma)
                          ? `${k.firma} (${k.vorname} ${k.nachname})`
                          : `${k.vorname} ${k.nachname}`.trim();
                        return (
                          <CommandItem
                            key={k.id}
                            value={label}
                            onSelect={() => selectKunde(k)}
                            className="cursor-pointer"
                          >
                            <Check className={cn("mr-2 h-3.5 w-3.5", form.kunde === label ? "opacity-100" : "opacity-0")} />
                            <div>
                              <p className="text-sm font-medium">{label}</p>
                              {k.email && <p className="text-xs text-muted-foreground">{k.email}</p>}
                            </div>
                          </CommandItem>
                        );
                      })}
                    </CommandGroup>
                  </Command>
                </PopoverContent>
              </Popover>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <Label htmlFor="kunde">Name / Firma *</Label>
              <Input
                id="kunde"
                data-testid="input-kunde"
                value={form.kunde}
                onChange={(e) => setField("kunde", e.target.value)}
                className="mt-1"
                placeholder="z.B. Müller AG oder Hans Müller"
              />
              {errors.kunde && <p className="text-sm text-destructive mt-1">{errors.kunde}</p>}
              {ansprechKunde && (
                <p className="text-xs text-muted-foreground mt-1" data-testid="text-ansprechperson">
                  Ansprechperson: {[ansprechKunde.anrede, ansprechKunde.vorname, ansprechKunde.nachname].filter(Boolean).join(" ") || "nicht hinterlegt"}
                  {" · "}Begrüssung auf der Rechnung: {ansprechBegruessung}
                  {" · "}Änderbar unter Kunden
                </p>
              )}
            </div>
            <div className="md:col-span-2">
              <Label htmlFor="kunde_adresse">Adresse</Label>
              <Textarea
                id="kunde_adresse"
                data-testid="input-kunde-adresse"
                value={form.kunde_adresse}
                onChange={(e) => setField("kunde_adresse", e.target.value)}
                rows={3}
                className="mt-1"
                placeholder={"Musterstrasse 1\n8000 Zürich"}
              />
            </div>
            <div>
              <Label htmlFor="kunde_email">E-Mail</Label>
              <Input id="kunde_email" type="email" data-testid="input-kunde-email" value={form.kunde_email} onChange={(e) => setField("kunde_email", e.target.value)} className="mt-1" />
            </div>
            <div>
              <Label htmlFor="kunde_telefon">Telefon</Label>
              <Input id="kunde_telefon" data-testid="input-kunde-telefon" value={form.kunde_telefon} onChange={(e) => setField("kunde_telefon", e.target.value)} className="mt-1" />
            </div>
          </div>
        </Card>

        {/* Preise und Kalkulationsart */}
        {darfPreiseSehen && (
          <Card className="p-6 bg-card">
            <h2 className="font-semibold mb-4" style={{ fontFamily: "var(--font-display)" }}>
              Finanzen &amp; Kalkulationsart
            </h2>

          {/* Kalkulationsart: klar sichtbarer Umschalter zwischen voller Vorkalkulation
              und einfachem Pauschalbetrag (Pauschalbetrag-Feature). Wird explizit in
              auftraege.angebots_typ gespeichert, nicht nur implizit abgeleitet. */}
            <div className="mb-5">
              <Label className="mb-2 block">Kalkulationsart *</Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                data-testid="radio-angebotstyp-detailliert"
                onClick={() => setField("angebots_typ", "detailliert")}
                className={cn(
                  "flex items-start gap-3 rounded-lg border-2 p-3 text-left transition-colors",
                  form.angebots_typ === "detailliert" ? "border-primary bg-primary/5" : "border-muted hover:border-muted-foreground/30"
                )}
              >
                <FileSpreadsheet className="h-5 w-5 mt-0.5 shrink-0" style={{ color: "#e8620a" }} />
                <div>
                  <div className="text-sm font-semibold">Detaillierte Vorkalkulation</div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Lohn nach Bereich, Material, Fremdleistungen, Risiko/Gewinn-Zuschlag —
                    für grössere/komplexe Aufträge. Wird nach dem Speichern in der
                    Vorkalkulation erfasst.
                  </p>
                </div>
              </button>
              <button
                type="button"
                data-testid="radio-angebotstyp-pauschal"
                onClick={() => setField("angebots_typ", "pauschal")}
                className={cn(
                  "flex items-start gap-3 rounded-lg border-2 p-3 text-left transition-colors",
                  form.angebots_typ === "pauschal" ? "border-primary bg-primary/5" : "border-muted hover:border-muted-foreground/30"
                )}
              >
                <Coins className="h-5 w-5 mt-0.5 shrink-0" style={{ color: "#e8620a" }} />
                <div>
                  <div className="text-sm font-semibold">Pauschalbetrag</div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Für einfache/kleine Aufträge: nur ein fixer Angebotspreis, keine
                    Vorkalkulation-Tabs nötig.
                  </p>
                </div>
              </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <Label htmlFor="angebots_betrag">
                  {form.angebots_typ === "pauschal" ? "Pauschal-Angebotsbetrag (brutto) *" : "Angebotsbetrag (brutto)"}
                </Label>
                <Input
                  id="angebots_betrag"
                  type="number"
                  step="0.01"
                  data-testid="input-angebots-betrag"
                  value={form.angebots_betrag}
                  onChange={(e) => setField("angebots_betrag", e.target.value)}
                  className={cn("mt-1", form.angebots_typ === "pauschal" && "border-primary")}
                  placeholder={form.angebots_typ === "pauschal" ? "z.B. 350.00" : undefined}
                />
                {form.angebots_typ === "pauschal" ? (
                  <p className="text-xs text-muted-foreground mt-1">
                    Dieser Betrag gilt als vereinbarter Pauschalpreis (inkl. MWST) und wird in der
                    Nachkalkulation als Vergleichswert statt einer Vorkalkulation angezeigt.
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground mt-1">
                    Wird bei „Detaillierte Vorkalkulation” automatisch aus der Vorkalkulation befüllt,
                    kann hier aber vorab manuell erfasst werden.
                  </p>
                )}
              </div>
              <div>
                <Label>Rechnungsbetrag</Label>
                <div className="mt-1 h-10 flex items-center px-3 rounded-md border border-dashed bg-muted/40 text-sm tabular-nums text-muted-foreground">
                  {formatCHF(existing?.rechnungs_betrag, form.waehrung)}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Ergibt sich automatisch aus den erfassten Rechnungen.
                </p>
              </div>
              <div>
                <Label>Währung</Label>
                <Select value={form.waehrung} onValueChange={(v) => setField("waehrung", v)}>
                  <SelectTrigger data-testid="select-waehrung" className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CHF">CHF</SelectItem>
                    <SelectItem value="EUR">EUR</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </Card>
        )}

        <div className="flex justify-end gap-3">
          <Link href={editing ? `/auftraege/${id}` : "/auftraege"}>
            <a><Button type="button" variant="outline">Abbrechen</Button></a>
          </Link>
          <Button
            type="submit"
            data-testid="button-save"
            disabled={mut.isPending}
            className="text-white"
            style={{ background: "hsl(var(--primary))" }}
          >
            <Save className="h-4 w-4 mr-2" />
            {mut.isPending ? "Speichert…" : editing ? "Änderungen speichern" : "Erstellen"}
          </Button>
        </div>
      </form>
    </div>
  );
}

// ─── Mitarbeiter Dropdown (synchron aus Mitarbeiter-Akte) ──────────────────────
function MitarbeiterSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { data: mitarbeiter = [] } = useQuery<{ id: string; vorname: string; nachname: string; status: string }[]>({
    queryKey: ["/api/mitarbeiter"],
    queryFn: () => apiRequest("GET", "/api/mitarbeiter").then(r => r.json()),
    staleTime: 30_000,
  });

  const aktive = mitarbeiter.filter(m => m.status === "aktiv" || !m.status);

  return (
    <Select
      value={value || "__none__"}
      onValueChange={(v) => onChange(v === "__none__" ? "" : v)}
    >
      <SelectTrigger className="mt-1" data-testid="select-verantwortlicher">
        <SelectValue placeholder="Mitarbeiter wählen…" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__none__">— kein Verantwortlicher</SelectItem>
        {aktive.map(m => (
          <SelectItem key={m.id} value={`${m.vorname} ${m.nachname}`}>
            {m.vorname} {m.nachname}
          </SelectItem>
        ))}
        {mitarbeiter.filter(m => m.status !== "aktiv" && m.status).map(m => (
          <SelectItem key={m.id} value={`${m.vorname} ${m.nachname}`} className="text-muted-foreground">
            {m.vorname} {m.nachname} (inaktiv)
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
