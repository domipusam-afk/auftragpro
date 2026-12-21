import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";

// Die zwei Rechnungsfirmen: 1 = Hauptfirma, 2 = zweite Firma (Einstellungen -> Zweite Firma).
// Die Auswahl "Firma" erscheint in der Oberflaeche nur, wenn die zweite Firma eingetragen ist.
export type FirmaNr = 1 | 2;

export function useFirmen() {
  const { data = [] } = useQuery<{ schluessel: string; wert: string | null }[]>({
    queryKey: ["/api/einstellungen"],
    queryFn: () => apiRequest("GET", "/api/einstellungen").then((r) => r.json()),
    staleTime: 60_000,
  });
  const wert = (k: string) => data.find((e) => e.schluessel === k)?.wert?.trim() || "";
  const firma1Name = wert("firmenname") || "Hauptfirma";
  const firma2Name = wert("firma2_firmenname");
  return {
    firma1Name,
    firma2Name,
    hatZweiteFirma: !!firma2Name,
    name: (nr: number | null | undefined) =>
      Number(nr) === 2 ? firma2Name || "Zweite Firma" : firma1Name,
  };
}
