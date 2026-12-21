import { Trash2, MapPin } from "lucide-react";

// Zeiteinträge pro Tag und Mitarbeiter gruppiert anzeigen:
// Kopfzeile "Mo 21.12.2026 · Name · Total", darunter jeder Zeitblock mit Start–Ende.

export interface ZeitZeile {
  id: string;
  auftrag_id?: string | null;
  mitarbeiter?: string | null;
  beschreibung?: string | null;
  datum: string;
  start_zeit?: string | null;
  end_zeit?: string | null;
  dauer_minuten?: number | null;
  ort?: string | null;
  maschinenpark?: string | null;
}

const WOCHENTAGE = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

export function datumMitWochentag(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  if (!m) return iso || "";
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return `${WOCHENTAGE[d.getUTCDay()]} ${m[3]}.${m[2]}.${m[1]}`;
}

function dauerText(min: number): string {
  if (!min) return "0min";
  const h = Math.floor(min / 60);
  const r = min % 60;
  return h > 0 ? `${h}h ${r}min` : `${r}min`;
}

export function gruppiereNachTag<T extends ZeitZeile>(eintraege: T[]) {
  const map = new Map<string, { key: string; datum: string; mitarbeiter: string; zeilen: T[]; minuten: number }>();
  for (const e of eintraege) {
    const ma = e.mitarbeiter || "—";
    const key = `${e.datum}|${ma}`;
    let g = map.get(key);
    if (!g) {
      g = { key, datum: e.datum, mitarbeiter: ma, zeilen: [], minuten: 0 };
      map.set(key, g);
    }
    g.zeilen.push(e);
    g.minuten += e.dauer_minuten || 0;
  }
  const liste = Array.from(map.values());
  liste.forEach((g) => g.zeilen.sort((a, b) => (a.start_zeit || "").localeCompare(b.start_zeit || "")));
  liste.sort((a, b) => b.datum.localeCompare(a.datum) || a.mitarbeiter.localeCompare(b.mitarbeiter));
  return liste;
}

export default function ZeitTageListe<T extends ZeitZeile>({
  eintraege,
  ortLabel,
  onDelete,
  auftragLabel,
  maxTage,
}: {
  eintraege: T[];
  ortLabel: (ort?: string | null, maschine?: string | null) => string;
  onDelete?: (id: string) => void;
  auftragLabel?: (auftragId: string | null | undefined) => string;
  maxTage?: number;
}) {
  let gruppen = gruppiereNachTag(eintraege);
  if (maxTage) gruppen = gruppen.slice(0, maxTage);
  return (
    <div className="space-y-3">
      {gruppen.map((g) => (
        <div key={g.key} className="rounded-lg border bg-card overflow-hidden" data-testid="zeit-tag">
          <div className="flex items-center justify-between gap-3 bg-muted/50 px-3 py-2">
            <div className="min-w-0">
              <span className="text-sm font-semibold">{datumMitWochentag(g.datum)}</span>
              <span className="text-xs text-muted-foreground ml-2">{g.mitarbeiter}</span>
            </div>
            <span className="text-sm font-bold shrink-0" style={{ color: "hsl(var(--primary))" }}>
              Total {dauerText(g.minuten)}
            </span>
          </div>
          <div className="divide-y">
            {g.zeilen.map((e) => {
              const auftrag = auftragLabel ? auftragLabel(e.auftrag_id) : "";
              return (
                <div key={e.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-mono">
                        {(e.start_zeit || "").slice(0, 5)} – {e.end_zeit ? e.end_zeit.slice(0, 5) : "läuft"}
                      </span>
                      {!!e.dauer_minuten && e.dauer_minuten > 0 && (
                        <span className="text-xs font-semibold text-muted-foreground">{dauerText(e.dauer_minuten)}</span>
                      )}
                      {e.ort && (
                        <span className="text-xs text-muted-foreground inline-flex items-center gap-0.5">
                          <MapPin className="h-3 w-3" />{ortLabel(e.ort, e.maschinenpark)}
                        </span>
                      )}
                      {auftrag && <span className="text-xs text-muted-foreground">{auftrag}</span>}
                    </div>
                    {e.beschreibung && e.beschreibung !== "Tagesarbeitszeit" && (
                      <p className="text-xs text-muted-foreground mt-0.5 truncate">{e.beschreibung}</p>
                    )}
                  </div>
                  {onDelete && (
                    <button
                      onClick={() => onDelete(e.id)}
                      className="text-muted-foreground hover:text-destructive shrink-0"
                      title="Eintrag löschen"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
