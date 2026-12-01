// Reviewed Canadian French wording for the renovation types a customer document
// prints as its scope title. Mirrors the entries in the frontend label table
// (src/lib/i18n/labelTable.js) so a Quebec quote reads the same in an emailed
// PDF as it does on the quote link.
export const RENOVATION_TYPES_FR: Record<string, string> = {
  '3PC Bathroom': 'Salle de bain 3 pièces',
  '4 Piece Bathroom': 'Salle de bain 4 pièces',
  'Powder Room': 'Salle d’eau',
  'Basement Bath New Build': 'Salle de bain de sous-sol (construction neuve)',
  'Full Kitchen Renovation': 'Rénovation complète de cuisine',
  'Home Renos': 'Rénovations résidentielles',
  'Miscellaneous Fees': 'Frais divers',
  'Tub to Shower Conversion': 'Conversion baignoire en douche',
  'Tile Install': 'Installation de céramique',
  'AFS Add-on': 'Avenant AFS',
};

/** French wording for a renovation type, or the value itself when none was reviewed. */
export const renovationTypeFr = (value: any): any => {
  const key = String(value ?? '').trim();
  return key && RENOVATION_TYPES_FR[key] ? RENOVATION_TYPES_FR[key] : value;
};