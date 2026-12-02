import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Download, Clock } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { downloadPdf } from "@/lib/pdf";
import { leistungsartLabel, summiereMinuten } from "@shared/arbeitszeit";

const openPdfInTab = (url: string, filename = "dokument.pdf") => { downloadPdf(url, filename); };


const MONATE = [
  { value: "1",  label: "Januar" },
  { value: "2",  label: "Februar" },
  { value: "3",  label: "März" },
  { value: "4",  label: "April" },
  { value: "5",  label: "Mai" },
  { value: "6",  label: "Juni" },
  { value: "7",  label: "Juli" },
  { value: "8",  label: "August" },
  { value: "9",  label: "September" },
  { value: "10", label: "Oktober" },
  { value: "11", label: "November" },
  { value: "12", label: "Dezember" },
];

const fmt = (n: number) =>
  n.toLocaleString("de-CH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function Lohnabrechnung() {
  const { toast } = useToast();
  const now = new Date();

  const [monat,          setMonat]          = useState(String(now.getMonth() + 1));
  const [jahr,           setJahr]           = useState(String(now.getFullYear()));
  const [mitarbeiter,    setMitarbeiter]    = useState("");
  const [stundenansatz,  setStundenansatz]  = useState("45");
  const [loading,        setLoading]        = useState(false);

  const { data: mitarbeiterListe = [] } = useQuery<any[]>({
    queryKey: ["/api/mitarbeiter"],
  });

  // Zeiteinträge für den gewählten Monat laden
  const { data: eintraege = [], isLoading: eintraegeLoading } = useQuery<any[]>({
    queryKey: ["/api/zeiteintraege", mitarbeiter, monat, jahr],
    queryFn: async () => {
      if (!mitarbeiter) return [];
      const r = await apiRequest("GET", "/api/zeiteintraege");
      const all: any[] = await r.json();
      const monPad = monat.padStart(2, "0");
      return all.filter((e: any) => {
        if (e.mitarbeiter !== mitarbeiter) return false;
        if (!e.datum) return false;
        const [y, m] = e.datum.split("-");
        return y === jahr && m === monPad;
      });
    },
    enabled: !!mitarbeiter,
  });

  const totalMin   = summiereMinuten(eintraege).arbeitMin;
  const ansatz     = Number(stundenansatz) || 0;

  // Alle Lohnwerte rechnet der Server (gleich wie im PDF)
  const { data: vorschau } = useQuery<any>({
    queryKey: ["/api/lohnabrechnung/vorschau", mitarbeiter, monat, jahr, ansatz],
    queryFn: async () => {
      const r = await apiRequest("POST", "/api/lohnabrechnung/vorschau", {
        mitarbeiter_name: mitarbeiter, monat, jahr, stundenansatz: ansatz,
      });
      if (!r.ok) throw new Error((await r.json()).message || "Fehler");
      return r.json();
    },
    enabled: !!mitarbeiter,
  });

  const istMonatslohn = vorschau?.lohnart === "monat";
  const totalStd    = vorschau?.ist_stunden ?? totalMin / 60;
  const soll        = vorschau?.soll_stunden ?? 0;
  const saldo       = vorschau?.saldo_stunden ?? 0;
  const bruttoLohn  = vorschau?.brutto_basis ?? 0;
  const dreizehnter = vorschau?.dreizehnter ?? 0;
  const dreizehnterFaellig = !!vorschau?.dreizehnter_faellig;
  const dreizehnterAktiv = !!vorschau?.dreizehnter_aktiv;
  const dreizehnterMonate = Number(vorschau?.dreizehnter_monate ?? 12);
  const auszahlungsmonatName = MONATE.find(m => m.value === String(vorschau?.dreizehnter_auszahlungsmonat ?? 11))?.label || "November";
  const bruttoTotal = vorschau?.brutto_total ?? 0;
  const abzuegeDetails: any[] = vorschau?.abzuege ?? [];
  const abzuegeTotal = vorschau?.abzuege_total ?? 0;
  const nettolohn    = vorschau?.netto ?? 0;
  const zeigeLohn    = !!vorschau && (istMonatslohn ? bruttoLohn > 0 : ansatz > 0);
  const fortschritt  = soll > 0 ? Math.min(100, Math.round((totalStd / soll) * 100)) : 0;
  const saldoText    = `${saldo >= 0 ? "+" : "-"}${Math.abs(saldo).toFixed(1).replace(".", ",")} Std.`;

  const handlePdf = async () => {
    if (!mitarbeiter) {
      toast({ title: "Mitarbeiter wählen", variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      const r = await apiRequest("POST", "/api/lohnabrechnung/pdf", {
          mitarbeiter_name: mitarbeiter,
          monat,
          jahr,
          stundenansatz: ansatz,
      });
      if (!r.ok) { const e = await r.json(); throw new Error(e.message); }
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const mName = MONATE.find(m => m.value === monat)?.label || monat;
      openPdfInTab(url, `Lohnabrechnung_${mName}_${jahr}.pdf`);
      toast({ title: "PDF erstellt", description: `Lohnabrechnung ${mName} ${jahr} für ${mitarbeiter} — wird im Browser geöffnet` });
    } catch (e: any) {
      toast({ title: "Fehler", description: e.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const monatName = MONATE.find(m => m.value === monat)?.label || monat;

  return (
    <div className="p-4 md:p-8 max-w-4xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-bold" style={{ fontFamily: "var(--font-display)" }}>
          Lohnabrechnung
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Monatsabrechnung pro Mitarbeiter als PDF
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Einstellungen */}
        <div className="lg:col-span-1 space-y-4">
          <Card className="p-4 space-y-4">
            <p className="text-sm font-semibold">Abrechnung erstellen</p>

            <div>
              <Label className="text-xs">Mitarbeiter</Label>
              <Select value={mitarbeiter} onValueChange={setMitarbeiter}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Mitarbeiter wählen…" />
                </SelectTrigger>
                <SelectContent>
                  {mitarbeiterListe.map((m: any) => (
                    <SelectItem key={m.id} value={`${m.vorname} ${m.nachname}`}>
                      {m.vorname} {m.nachname}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Monat</Label>
                <Select value={monat} onValueChange={setMonat}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MONATE.map(m => (
                      <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Jahr</Label>
                <Select value={jahr} onValueChange={setJahr}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {[2024, 2025, 2026, 2027].map(y => (
                      <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {istMonatslohn ? (
              <div className="rounded-md bg-muted/50 p-3 text-xs">
                <p className="font-medium">Festanstellung (Monatslohn)</p>
                <p className="text-muted-foreground mt-1">
                  Brutto-Monatslohn: CHF {fmt(vorschau?.monatslohn_brutto || 0)}. Pensum: {vorschau?.pensum_prozent}%.
                  Der Lohn ist fest und hängt nicht von den Stunden ab. Änderbar in der Mitarbeiterakte.
                </p>
              </div>
            ) : (
            <div>
              <Label className="text-xs">Stundenansatz CHF (optional)</Label>
              <Input
                type="number"
                value={stundenansatz}
                min={0}
                step="0.50"
                className="w-full sm:max-w-sm"
                onChange={e => setStundenansatz(e.target.value)}
                placeholder="z.B. 45.00"
              />
              <p className="text-xs text-muted-foreground mt-1">
                Wird für Bruttolohn-Berechnung verwendet.
              </p>
            </div>
            )}

            {/* 13. Monatslohn: automatisch im Auszahlungsmonat */}
            {dreizehnterAktiv && (
              <div className="rounded-md bg-muted/50 p-3 text-xs">
                <p className="font-medium">13. Monatslohn</p>
                <p className="text-muted-foreground mt-1">
                  {dreizehnterFaellig
                    ? `Wird in dieser Abrechnung automatisch ausbezahlt (${dreizehnterMonate.toLocaleString("de-CH")} von 12 Monaten, nach Eintrittsdatum).`
                    : `Wird nur im ${auszahlungsmonatName} ausbezahlt, nicht in diesem Monat.`}
                </p>
              </div>
            )}

            <Button
              className="w-full bg-[#6b4c2a] hover:bg-[#5a3e22] text-white"
              onClick={handlePdf}
              disabled={loading || !mitarbeiter}
            >
              <Download className="w-4 h-4 mr-2" />
              {loading ? "PDF wird erstellt..." : "Lohnabrechnung PDF"}
            </Button>
          </Card>

          {/* Lohn-Aufstellung */}
          {mitarbeiter && zeigeLohn && (
            <Card className="p-4 space-y-2">
              <p className="text-sm font-semibold mb-3">Lohn-Aufstellung</p>

              {/* Bruttolohn */}
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">{istMonatslohn ? "Monatslohn brutto" : "Bruttolohn"}</span>
                <span className="tabular-nums font-medium">CHF {fmt(bruttoLohn)}</span>
              </div>

              {/* 13. Monatslohn */}
              {dreizehnterFaellig && (
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">+ 13. Monatslohn ({dreizehnterMonate.toLocaleString("de-CH")}/12)</span>
                  <span className="tabular-nums text-green-700 dark:text-green-400">
                    CHF {fmt(dreizehnter)}
                  </span>
                </div>
              )}

              {/* Brutto Total */}
              {dreizehnterFaellig && (
                <div className="flex justify-between text-sm border-t pt-1 mt-1">
                  <span className="font-medium">= Brutto Total</span>
                  <span className="tabular-nums font-medium">CHF {fmt(bruttoTotal)}</span>
                </div>
              )}

              {/* Abzüge */}
              <div className="border-t pt-2 mt-1 space-y-1">
                {abzuegeDetails.map(a => (
                  <div key={a.key} className="flex justify-between text-sm">
                    <span className="text-muted-foreground">
                      - {a.label}{a.fix != null ? "" : ` (${(a.rate * 100).toLocaleString("de-CH", { maximumFractionDigits: 3 })}%)`}
                    </span>
                    <span className="tabular-nums text-red-600 dark:text-red-400">
                      CHF -{fmt(a.betrag)}
                    </span>
                  </div>
                ))}
              </div>

              {/* Nettolohn */}
              <div className="flex justify-between items-baseline border-t-2 pt-2 mt-1">
                <span className="font-bold text-base">= Nettolohn</span>
                <span
                  className="tabular-nums font-bold text-lg"
                  style={{ color: "#e07b2a" }}
                >
                  CHF {fmt(nettolohn)}
                </span>
              </div>

              <p className="text-xs text-muted-foreground pt-1">
                Abzüge total: CHF {fmt(abzuegeTotal)} (Richtwerte laut Einstellungen{vorschau?.bvg_prozent ? ` und BVG ${Number(vorschau.bvg_prozent).toLocaleString("de-CH")} %` : ", ohne BVG"})
              </p>
            </Card>
          )}
        </div>

        {/* Vorschau */}
        <div className="lg:col-span-2 space-y-4">
          {/* Stunden-Übersicht */}
          {mitarbeiter && vorschau && (
            <Card className="p-4 space-y-3">
              <p className="text-sm font-semibold">Stunden-Übersicht · {monatName} {jahr}</p>
              <div className="grid grid-cols-3 gap-3 text-center">
                <div>
                  <p className="text-xl font-bold tabular-nums">{totalStd.toFixed(1).replace(".", ",")}</p>
                  <p className="text-xs text-muted-foreground">Gearbeitet (Std.)</p>
                </div>
                <div>
                  <p className="text-xl font-bold tabular-nums">{soll.toFixed(1).replace(".", ",")}</p>
                  <p className="text-xs text-muted-foreground">Soll bei {vorschau.pensum_prozent}% (Std.)</p>
                </div>
                <div>
                  <p className={`text-xl font-bold tabular-nums ${saldo >= 0 ? "text-green-700 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>{saldoText}</p>
                  <p className="text-xs text-muted-foreground">{saldo >= 0 ? "im Plus" : "im Minus"}</p>
                </div>
              </div>
              {vorschau.kompensation_stunden > 0 && (
                <p className="text-xs text-muted-foreground">
                  Kompensation (Zeitausgleich bezogen): {String(vorschau.kompensation_stunden.toFixed(1)).replace(".", ",")} Std. Sie zählt nicht als gearbeitet, gleicht aber den Saldo aus.
                </p>
              )}
              <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                <div className="h-full bg-[#6b4c2a]" style={{ width: `${fortschritt}%` }} />
              </div>
              <p className="text-xs text-muted-foreground">
                Soll = Arbeitstage (Mo–Fr{vorschau.feiertage_im_monat > 0 ? `, ohne ${vorschau.feiertage_im_monat} Feiertag${vorschau.feiertage_im_monat > 1 ? "e" : ""}` : ""}{vorschau.abwesenheit_tage > 0 ? `, ohne ${vorschau.abwesenheit_tage} Tag${vorschau.abwesenheit_tage > 1 ? "e" : ""} Ferien/Frei` : ""}) im Monat ÷ 5 × {vorschau.wochenstunden} Std./Woche × Pensum. {eintraege.length} Einträge.
              </p>
            </Card>
          )}

          {/* Eintrags-Tabelle */}
          <Card className="bg-card overflow-hidden">
            <div className="p-4 border-b">
              <p className="text-sm font-semibold">
                {mitarbeiter
                  ? `Zeiteinträge: ${mitarbeiter} · ${monatName} ${jahr}`
                  : "Mitarbeiter wählen für Vorschau"}
              </p>
            </div>

            {!mitarbeiter ? (
              <div className="p-8 text-center text-muted-foreground text-sm">
                Bitte zuerst einen Mitarbeiter auswählen.
              </div>
            ) : eintraegeLoading ? (
              <div className="p-6 space-y-2">
                <Skeleton className="h-10" /><Skeleton className="h-10" /><Skeleton className="h-10" />
              </div>
            ) : eintraege.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground text-sm">
                Keine Zeiteinträge für {monatName} {jahr}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[500px]">
                  <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="text-left px-4 py-2 font-medium">Datum</th>
                      <th className="text-left px-4 py-2 font-medium">Auftrag</th>
                      <th className="text-left px-4 py-2 font-medium hidden sm:table-cell">Tätigkeit</th>
                      <th className="text-center px-4 py-2 font-medium">Zeit</th>
                      <th className="text-right px-4 py-2 font-medium">Stunden</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {eintraege.map((e: any, i: number) => {
                      const datFmt = e.datum
                        ? new Date(e.datum + "T00:00:00").toLocaleDateString("de-CH", {
                            day: "2-digit", month: "2-digit",
                          })
                        : "—";
                      const stdH = ((e.dauer_minuten || 0) / 60).toFixed(2);
                      return (
                        <tr key={e.id} className={i % 2 === 1 ? "bg-muted/20" : ""}>
                          <td className="px-4 py-2 tabular-nums text-xs">{datFmt}</td>
                          <td className="px-4 py-2 text-xs text-muted-foreground">
                            {e.auftrag_id ? e.auftrag_id.slice(0, 8) + "…" : "Frei"}
                          </td>
                          <td className="px-4 py-2 text-xs text-muted-foreground hidden sm:table-cell truncate max-w-[150px]">
                            {e.leistungsart && e.leistungsart !== "100" ? `${leistungsartLabel(e.leistungsart)}${e.beschreibung ? " · " : ""}` : ""}{e.beschreibung || (e.leistungsart && e.leistungsart !== "100" ? "" : "—")}
                          </td>
                          <td className="px-4 py-2 text-center text-xs tabular-nums">
                            {(e.start_zeit || "").slice(0,5)} – {(e.end_zeit || "").slice(0,5)}
                          </td>
                          <td className="px-4 py-2 text-right font-semibold tabular-nums text-xs text-[#6b4c2a]">
                            {stdH}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-muted/50 border-t-2">
                    <tr>
                      <td colSpan={3} className="px-4 py-2 text-xs font-bold text-right hidden sm:table-cell">Total gearbeitet:</td>
                      <td colSpan={1} className="px-4 py-2 text-xs font-bold text-right sm:hidden">Total:</td>
                      <td className="px-4 py-2 text-center text-xs font-bold"></td>
                      <td className="px-4 py-2 text-right text-xs font-bold text-[#6b4c2a] tabular-nums">
                        {(totalMin / 60).toFixed(2)} Std.
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
