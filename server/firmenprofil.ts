// Zwei Rechnungsfirmen: Firma 1 = die normalen Einstellungen, Firma 2 = die Werte
// mit Praefix "firma2_" (Firmenname, UID/MWST-Nr., IBAN, Bank). Logo, Adresse,
// Telefon und E-Mail bleiben fuer beide gleich. Fuer Firma 2 werden die Werte
// exakt uebernommen: fehlt etwas, wird NIE auf die Daten von Firma 1 zurueckgegriffen,
// sondern das Dokument mit einer klaren Meldung abgelehnt.
export function firmenProfilAnwenden(
  sMap: Record<string, string>,
  firmaNr: unknown,
): { sMap: Record<string, string>; fehler?: string } {
  if (Number(firmaNr) !== 2) return { sMap };
  const name = (sMap.firma2_firmenname || "").trim();
  const uid = (sMap.firma2_uid_nummer || "").trim();
  const iban = (sMap.firma2_bank_iban || "").trim();
  const fehlt: string[] = [];
  if (!name) fehlt.push("Firmenname");
  if (!uid) fehlt.push("UID-/MWST-Nummer");
  if (!iban) fehlt.push("IBAN");
  if (fehlt.length > 0) {
    return {
      sMap,
      fehler: `Für die zweite Firma fehlen Angaben (${fehlt.join(", ")}). Bitte unter Einstellungen → Firmendaten ergänzen.`,
    };
  }
  return {
    sMap: {
      ...sMap,
      firmenname: name,
      uid_nummer: uid,
      bank_iban: iban,
      bank_name: (sMap.firma2_bank_name || "").trim(),
    },
  };
}
