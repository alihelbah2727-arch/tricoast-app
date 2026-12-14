/**
 * Reviewed English → Canadian French label table.
 *
 * The quote builder and quote preview carry a large number of labels written
 * directly in the markup (older than the key dictionary in translations.js).
 * Wrapping each one in its own dotted key would scatter the same wording over
 * hundreds of call sites, so the reviewed wording for those labels lives here,
 * once, and the components look it up by the English text they already show.
 *
 * Rules:
 *  - Keys are the EXACT English text rendered today (trimmed).
 *  - Values are display text only. Nothing that is stored, priced, matched or
 *    used as an identifier may be translated through this table.
 *  - Canadian French (fr-CA) wording: "soumission" for quote, "courriel" for
 *    email, "poste" for line item, "avenant" for add-on contract.
 */

import { FR_QUOTE_LABELS } from '@/lib/i18n/frQuoteBuilder';
import { FR_DASHBOARD_LABELS } from '@/lib/i18n/frDashboard';
import { FR_LEADS_LABELS } from '@/lib/i18n/frLeads';

export const FR_LABELS = {
  // ── Quote document labels (preview, scope, contract) ────────────────────
  QUOTATION: 'SOUMISSION',
  'SCOPE OF WORK': 'PORTÉE DES TRAVAUX',
  'Scope of Work': 'Portée des travaux',
  Customer: 'Client',
  Consultant: 'Consultant',
  'Customer & Consultant Info': 'Renseignements du client et du consultant',
  Store: 'Magasin',
  'Store:': 'Magasin :',
  District: 'District',
  'District:': 'District :',
  Description: 'Description',
  Material: 'Matériaux',
  'Material Allowances': 'Provisions pour matériaux',
  Allowances: 'Provisions',
  Allowance: 'Provision',
  'Unit Price': 'Prix unitaire',
  'Price / Allowance': 'Prix / provision',
  Qty: 'Qté',
  Total: 'Total',
  'Quote Totals': 'Totaux de la soumission',
  'Services Subtotal': 'Sous-total services',
  'Materials Subtotal': 'Sous-total matériaux',
  'Management Fee (25%)': 'Frais de gestion (25 %)',
  '25% Management Fee': 'Frais de gestion de 25 %',
  'Subtotal (pre-tax)': 'Sous-total (avant taxes)',
  TOTAL: 'TOTAL',
  'TOTAL (incl. HST)': 'TOTAL (HST incluse)',
  'TOTAL (incl. GST)': 'TOTAL (TPS incluse)',
  'incl.': 'incl.',
  HST: 'TVH',
  GST: 'TPS',
  QST: 'TVQ',
  Notes: 'Notes',
  'After Sold Notes': 'Notes après la vente',
  'Optional Line Items': 'Postes optionnels',
  'Optional material — not included in total': 'Matériau optionnel — non inclus dans le total',
  'Project Monthly Loan Estimate': 'Estimation du prêt mensuel du projet',
  'per month for 60 months at 8.99% APR': 'par mois pendant 60 mois à 8,99 % (taux annuel)',
  'Home Depot Project Loan': 'Prêt de projet Home Depot',
  'Apply here': 'Demander ici',
  'Combined Total': 'Total combiné',
  'Combined Total (incl. tax)': 'Total combiné (taxes incluses)',
  'Merged From': 'Fusionné de',
  'Merged from:': 'Fusionné de :',
  'Job Breakdown': 'Répartition des travaux',
  'Contract Signatures': 'Signatures du contrat',
  'Customer Signature': 'Signature du client',
  'Sales Rep Signature': 'Signature du représentant',
  'Printed name:': 'Nom en lettres moulées :',
  'Not yet signed': 'Pas encore signé',
  'Prices valid for 30 days': 'Prix valides pour 30 jours',

  // ── Scope section headings (catalog trade names) ────────────────────────
  // Every scope-of-work section is titled with its catalog trade name, so the
  // headings are translated here: reviewed wording, no network call. Keys are
  // the trade names in CONSTRUCTION_ORDER (quoteUtils), trimmed.
  'Demolition (3PC)': 'Démolition (3 pièces)',
  Demolition: 'Démolition',
  'Framing / drywall': 'Charpente / gypse',
  'Structural / Door Install': 'Structure / pose de porte',
  'Tub / Shower Area': 'Zone baignoire / douche',
  'Flooring and Wall Install': 'Pose de plancher et de mur',
  'Floor and Wall Install': 'Pose de plancher et de mur',
  Plumbing: 'Plomberie',
  'Plummbing - Existing': 'Plomberie – existant',
  Electrical: 'Électricité',
  HVAC: 'CVAC',
  'Drywall / Tape': 'Gypse / jointoiement',
  Painting: 'Peinture',
  Disposal: 'Broyeur à déchets',
  'Powder Room': 'Salle d’eau',
  'Flooring / Trim / Doors': 'Plancher / moulures / portes',
  'Kitchen Installation': 'Installation de cuisine',
  Backsplash: 'Dosseret',
  Stairs: 'Escalier',
  Appliances: 'Électroménagers',
  'Laundry room': 'Salle de lavage',
  Flooring: 'Plancher',
  'Add ons / custom finishes': 'Ajouts / finis sur mesure',
  'Add ons / Custom Finishes': 'Ajouts / finis sur mesure',
  'Shower Glass Options': 'Options de verre de douche',
  Custom: 'Personnalisé',
  'Tub-To-Shower': 'Baignoire à douche',
  Permits: 'Permis',
  Labour: 'Main-d’œuvre',
  'Prices are valid for 30 days from the quote date.': 'Les prix sont valides 30 jours à compter de la date de la soumission.',

  // ── Quote builder chrome (page, dialogs, panels) ────────────────────────
  'Go back': 'Retour',
  Retry: 'Réessayer',
  'Retry now': 'Réessayer',
  Approve: 'Approuver',
  Reject: 'Rejeter',
  'Save Version': 'Enregistrer la version',
  'Add-On Contracts:': 'Contrats d’avenant :',
  'Strata Permit Required?': 'Permis de copropriété requis ?',
  'Does the strata require permits for this renovation?': 'La copropriété exige-t-elle des permis pour cette rénovation ?',
  'If yes, a General Permit service item will be added automatically.':
    'Si oui, un poste de service « permis général » sera ajouté automatiquement.',
  'No — Skip': 'Non — Ignorer',
  'Yes — Add General Permit': 'Oui — Ajouter le permis général',

  'Add Service Line': 'Ajouter une ligne de service',
  'Add Optional Line Item': 'Ajouter un poste optionnel',
  'Add Optional Item': 'Ajouter un poste optionnel',
  'Add Another Optional Item': 'Ajouter un autre poste optionnel',
  'Add Custom Item': 'Ajouter un poste personnalisé',
  'Add Custom Optional': 'Ajouter un optionnel personnalisé',
  'Add Custom Optional Item': 'Ajouter un poste optionnel personnalisé',
  'Suggest a Line Item': 'Suggérer un poste',
  'Bulk Edit': 'Modification en lot',
  'Exit Bulk Edit': 'Quitter la modification en lot',
  'Select All': 'Tout sélectionner',
  'Optional Items Gallery': 'Galerie de postes optionnels',
  'Mark as Approved': 'Marquer comme approuvé',
  'Mark as Pending': 'Marquer comme en attente',
  'No service lines.': 'Aucune ligne de service.',
  'No material lines.': 'Aucune ligne de matériau.',
  'No items found': 'Aucun élément trouvé',
  'Not included in total': 'Non inclus dans le total',

  // ── Service catalog panel (browsing and adding items) ───────────────────
  'Service Catalog': 'Catalogue de services',
  'All services': 'Tous les services',
  'All Items': 'Tous les articles',
  Favorites: 'Favoris',
  'Recently Used': 'Utilisés récemment',
  'Search by name, description or service #…': 'Rechercher par nom, description ou no de service…',
  'Search the service catalog': 'Rechercher dans le catalogue de services',
  'Loading catalog…': 'Chargement du catalogue…',
  'Load more items': 'Charger plus d’articles',
  'No items match those filters.': 'Aucun article ne correspond à ces filtres.',
  'No favorites for this renovation type yet. Star an item to keep it here.':
    'Aucun favori pour ce type de rénovation. Ajoutez une étoile à un article pour le garder ici.',
  'Nothing used yet for this renovation type. Items you add will show up here.':
    'Rien d’utilisé pour ce type de rénovation. Les articles que vous ajoutez apparaîtront ici.',
  'The catalog could not be loaded. Close and reopen the panel to try again.':
    'Le catalogue n’a pas pu être chargé. Fermez et rouvrez le panneau pour réessayer.',
  'Select items to add them in one go.': 'Sélectionnez des articles pour les ajouter en une seule fois.',
  'Add Selected': 'Ajouter la sélection',
  selected: 'sélectionné(s)',
  'In quote': 'Sur la soumission',
  each: 'chacun',
  'Priced for': 'Prix pour',
  'No additional details available.': 'Aucun détail supplémentaire.',
  'Remove from favorites': 'Retirer des favoris',
  'Save to favorites': 'Ajouter aux favoris',
  'Already on this quote': 'Déjà sur cette soumission',
  'Increase existing quantity': 'Augmenter la quantité existante',
  'Adds the selected quantity to the line already on the quote.':
    'Ajoute la quantité sélectionnée à la ligne déjà sur la soumission.',
  Skip: 'Ignorer',
  'Leaves those lines untouched and adds everything else.':
    'Laisse ces lignes intactes et ajoute tout le reste.',
  Continue: 'Continuer',
  'Remove them': 'Les retirer',
  'This quote is sold and locked — items can be reviewed but not added.':
    'Cette soumission est vendue et verrouillée — les articles peuvent être consultés mais non ajoutés.',

  'Add Material Line': 'Ajouter une ligne de matériau',
  'Add New Material': 'Ajouter un matériau',
  Add: 'Ajouter',
  Cancel: 'Annuler',
  Upload: 'Téléverser',
  'Add Service from Catalog': 'Ajouter un service du catalogue',
  'Upload File': 'Téléverser un fichier',
  'Uploading...': 'Téléversement…',
  'Add more files or drag & drop here': 'Ajouter des fichiers ou glisser-déposer ici',
  'At least one Drawing or Photo attachment is required. Commission will not be paid until at least one Drawing or Photo is attached.':
    'Au moins une pièce jointe « plan ou photo » est requise. La commission ne sera pas versée avant qu’au moins un plan ou une photo soit joint.',
  Calculator: 'Calculatrice',
  'Clear override': 'Effacer la substitution',
  'Admin: Override Total': 'Admin : remplacer le total',

  // ── Sales quote detail modal ───────────────────────────────────────────
  Renovation: 'Rénovation',
  Services: 'Services',
  Materials: 'Matériaux',
  Optional: 'Optionnel',
  'Total:': 'Total :',
  'before tax': 'avant taxes',
  Close: 'Fermer',
  Preview: 'Aperçu',
  'Open full editor': 'Ouvrir l’éditeur complet',
  'Back to summary': 'Retour au sommaire',
  Editing: 'Modification de',
  Previewing: 'Aperçu de',
  'Loading…': 'Chargement…',
  'Loading quote…': 'Chargement de la soumission…',
  'Quote not found': 'Soumission introuvable',
  'This quote could not be loaded.': 'Cette soumission n’a pas pu être chargée.',
  'Unknown customer': 'Client inconnu',
  'Loading line items…': 'Chargement des postes…',
  "This quote's line items could not be loaded.": 'Les postes de cette soumission n’ont pas pu être chargés.',
  'No line items on this quote yet.': 'Aucun poste sur cette soumission pour l’instant.',
  'Material AFS': 'AFS matériaux',
  'Open the Material AFS / add-on / credits panel for this sold job':
    'Ouvrir le panneau AFS matériaux / avenant / crédits de ce travail vendu',
  Merged: 'Fusionné',

  // ── Sales dashboard shell, command strip and search ─────────────────────
  Sales: 'Ventes',
  'Search once, then work the pipeline.': 'Cherchez une fois, puis travaillez le pipeline.',
  'Daily briefing': 'Bref quotidien',
  'Daily Briefing': 'Bref quotidien',
  'Good morning': 'Bonjour',
  'Good afternoon': 'Bon après-midi',
  'Good evening': 'Bonsoir',
  there: 'vous',
  Minimize: 'Réduire',
  Expand: 'Agrandir',
  Live: 'En direct',
  'Signed Contracts': 'Contrats signés',
  'Quote Engagement': 'Engagement des soumissions',
  'My Commission': 'Ma commission',
  'Win / Loss': 'Gains / pertes',
  'Lead Performance': 'Rendement des prospects',
  Analytics: 'Analytique',
  Regions: 'Régions',
  Calendar: 'Calendrier',
  'Manager Overview': 'Vue d’ensemble gestionnaire',
  'Lead Automation': 'Automatisation des prospects',
  'AI Calling': 'Appels IA',
  Lead: 'Prospect',
  Quote: 'Soumission',
  Show: 'Afficher',
  'Upcoming visits': 'Visites à venir',
  'Upcoming site visits': 'Visites techniques à venir',
  'Next {days} days · {count} visit': 'Prochains {days} jours · {count} visite',
  'Next {days} days · {count} visits': 'Prochains {days} jours · {count} visites',
  'No site visits scheduled in the next {days} days.': 'Aucune visite technique prévue dans les {days} prochains jours.',
  'Search leads by #, name, phone or Booking ID…': 'Rechercher un prospect par no, nom, téléphone ou no de réservation…',
  'Search quotes by customer name…': 'Rechercher une soumission par nom du client…',
  'Search leads': 'Rechercher des prospects',
  'Search quotes': 'Rechercher des soumissions',
  'Clear search': 'Effacer la recherche',

  // ── Sales quick filters ────────────────────────────────────────────────
  Filter: 'Filtrer',
  Filters: 'Filtres',
  Clear: 'Effacer',
  Source: 'Source',
  'All sources': 'Toutes les sources',
  'Online / Web': 'En ligne / Web',
  'Walk-in / Phone': 'Visite en magasin / Téléphone',
  'Referral / Repeat': 'Référence / Client fidèle',
  'Manual / Imported': 'Manuel / Importé',
  All: 'Tous',
  New: 'Nouveau',
  Pending: 'En attente',
  Sent: 'Envoyé',
  Sold: 'Vendu',
  'Sold Paid in Full': 'Vendu payé en entier',
  Cancelled: 'Annulé',
  'In Progress': 'En cours',
  'On Hold': 'En suspens',
  Lost: 'Perdu',
  'No Opportunity': 'Sans possibilité',

  // ── Daily briefing ─────────────────────────────────────────────────────
  'Sold This Week': 'Vendus cette semaine',
  'Week Revenue': 'Revenu de la semaine',
  'Quotes Pending': 'Soumissions en attente',
  'Pending Quotes': 'Soumissions en attente',
  'New Quotes': 'Nouvelles soumissions',
  'New Leads Today': 'Nouveaux prospects aujourd’hui',
  'Site Visits Today': 'Visites techniques aujourd’hui',
  'Total Sold': 'Total vendu',
  'All Sold Quotes': 'Toutes les soumissions vendues',
  'Incomplete POs': 'Bons de commande incomplets',
  'Pending Approvals': 'Approbations en attente',
  'Flagged Docs': 'Documents signalés',
  'Flagged Quotes': 'Soumissions signalées',
  'Stale Leads': 'Prospects dormants',
  'Deliveries Today': 'Livraisons aujourd’hui',
  'Attention Required': 'Attention requise',
  'All clear — no urgent items today': 'Tout est en ordre — aucun élément urgent aujourd’hui',
  '{n} urgent': '{n} urgent',
  '{n} urgents': '{n} urgents',
  '{n} quote flagged for documentation issues': '{n} soumission signalée pour un problème de documentation',
  '{n} quotes flagged for documentation issues': '{n} soumissions signalées pour un problème de documentation',
  '{n} quote pending your approval': '{n} soumission en attente de votre approbation',
  '{n} quotes pending your approval': '{n} soumissions en attente de votre approbation',
  '{n} lead stale for 7+ days': '{n} prospect dormant depuis 7 jours ou plus',
  '{n} leads stale for 7+ days': '{n} prospects dormants depuis 7 jours ou plus',
  '{n} site visit scheduled today': '{n} visite technique prévue aujourd’hui',
  '{n} site visits scheduled today': '{n} visites techniques prévues aujourd’hui',
  '{n} material delivery expected today': '{n} livraison de matériaux prévue aujourd’hui',
  '{n} material deliveries expected today': '{n} livraisons de matériaux prévues aujourd’hui',
  '{n} incomplete purchase order': '{n} bon de commande incomplet',
  '{n} incomplete purchase orders': '{n} bons de commande incomplets',

  // ── Leads list ─────────────────────────────────────────────────────────
  Leads: 'Prospects',
  '{n} assigned lead': '{n} prospect assigné',
  '{n} assigned leads': '{n} prospects assignés',
  '{n} total lead': '{n} prospect au total',
  '{n} total leads': '{n} prospects au total',
  'Lead numbers:': 'Numéros de prospect :',
  'Import CSV': 'Importer un CSV',
  'Export Excel': 'Exporter Excel',
  'Create Quote': 'Créer une soumission',
  'Add Lead': 'Ajouter un prospect',
  'Funnel filter:': 'Filtre d’entonnoir :',
  'Action Items & Activities': 'Tâches et activités',
  'Action Items': 'Tâches',
  'Overdue Follow-ups': 'Suivis en retard',
  '{n} new': '{n} nouveau',
  '{n} news': '{n} nouveaux',
  '{n} overdue': '{n} en retard',
  '{n} hidden': '{n} masqué',
  '{n} hiddens': '{n} masqués',
  'Merged duplicates': 'Doublons fusionnés',
  '{n} merged': '{n} fusionné',
  '{n} mergeds': '{n} fusionnés',
  'Parent:': 'Parent :',
  'Other leads for this customer': 'Autres demandes pour ce client',
  '{n} linked': '{n} liée',
  '{n} linkeds': '{n} liées',
  'What is this?': 'Qu’est-ce que c’est ?',
  'Main lead:': 'Demande principale :',
  View: 'Voir',
  'Missing info': 'Renseignements manquants',
  'phone number': 'numéro de téléphone',
  'assigned rep': 'représentant assigné',
  'site visit date': 'date de visite technique',
  'Global filters — applied to all views': 'Filtres globaux — appliqués à toutes les vues',
  'Search by customer name, lead #, Booking ID or phone...': 'Rechercher par nom du client, no de prospect, no de réservation ou téléphone…',
  'Lead Type': 'Type de prospect',
  'Renovation Type': 'Type de rénovation',
  'All Lead Types': 'Tous les types de prospects',
  'All Renovation Types': 'Tous les types de rénovation',
  'All Reps': 'Tous les représentants',
  'All Regions': 'Toutes les régions',
  'No activity 48h+': 'Aucune activité 48 h+',
  'Lead ID': 'No de prospect',
  Contact: 'Coordonnées',
  Assigned: 'Assigné',
  Origin: 'Origine',
  Created: 'Créé',
  Actions: 'Actions',
  '{n} lead selected': '{n} prospect sélectionné',
  '{n} leads selected': '{n} prospects sélectionnés',
  'Delete selected': 'Supprimer la sélection',
  'Stores:': 'Magasins :',
  'Reps:': 'Représentants :',
  'Types:': 'Types :',
  'Statuses:': 'Statuts :',
  'Rep:': 'Représentant :',
  // Filter dropdowns, status pills and the sales action strip
  'All': 'Tous',
  'New': 'Nouveau',
  'Pending': 'En attente',
  'Sent': 'Envoyée',
  'Sold': 'Vendu',
  'Lost': 'Perdu',
  'Lead': 'Prospect',
  'Quote': 'Soumission',
  'Show': 'Afficher',
  'Filter': 'Filtre',
  'Clear': 'Effacer',
  'Clear filters': 'Effacer les filtres',
  'Clear all': 'Tout effacer',
  'Clear dates': 'Effacer les dates',
  'Live': 'En direct',
  'Site Visit': 'Visite technique',
  'All Site Visits': 'Toutes les visites techniques',
  'Booked': 'Réservée',
  'Not Booked': 'Non réservée',
  'Sales Rep': 'Représentant des ventes',
  'All Sales Reps': 'Tous les représentants des ventes',
  'Region': 'Région',
  'Quote Date Range': 'Période des soumissions',
  'Date Range': 'Période',
  'From': 'Du',
  'To': 'Au',
  'All Types': 'Tous les types',
  'Regular': 'Régulier',
  'All Leads': 'Tous les prospects',
  'Private': 'Privé',
  'Not Private': 'Non privé',
  'Search by customer name...': 'Rechercher par nom du client…',
  'Showing': 'Affichage de',
  'lead matching your filters': 'prospect correspondant aux filtres',
  'leads matching your filters': 'prospects correspondant aux filtres',

  // ── Customer-facing quote document (quote link + quote PDF) ────────────
  'A Proud Canadian Company': 'Une fière entreprise canadienne',
  "The Home Depot's Trusted National Renovator": 'Le rénovateur national de confiance de Home Depot',
  'MERGED TOTAL': 'TOTAL COMBINÉ',
  'PST+GST': 'TVP+TPS',
  'Condo Surcharge (10%):': 'Frais de copropriété (10 %) :',
  'Low monthly cost on The Home Depot Project Loan': 'Versement mensuel abordable avec le prêt de projet Home Depot',
  'Prices valid for 30 days • Home Services': 'Prix valides 30 jours • Services d’installation',
  'unit price': 'prix unitaire',
  allowance: 'provision',
  'Subtotal:': 'Sous-total :',
  'Notes:': 'Notes :',
  'After Sold Notes:': 'Notes après la vente :',
  'Quote Not Found': 'Soumission introuvable',
  'This quote link may be invalid or expired. Please contact your consultant for a new link.':
    'Ce lien de soumission est peut-être invalide ou expiré. Veuillez communiquer avec votre consultant pour obtenir un nouveau lien.',
  'Quote not found. Please check your link or contact your consultant.':
    'Soumission introuvable. Vérifiez votre lien ou communiquez avec votre consultant.',
  'Unable to load quote. Please check your link or contact your consultant.':
    'Impossible de charger la soumission. Vérifiez votre lien ou communiquez avec votre consultant.',
  'Quote:': 'Soumission :',

  // Renovation types (customer documents print these as the scope title)
  '3PC Bathroom': 'Salle de bain 3 pièces',
  '4 Piece Bathroom': 'Salle de bain 4 pièces',
  'Basement Bath New Build': 'Salle de bain de sous-sol (construction neuve)',
  'Full Kitchen Renovation': 'Rénovation complète de cuisine',
  'Home Renos': 'Rénovations résidentielles',
  'Miscellaneous Fees': 'Frais divers',
  'Tub to Shower Conversion': 'Conversion baignoire en douche',
  'Tile Install': 'Installation de céramique',
  'AFS Add-on': 'Avenant AFS',

  // ── Customer-facing contract page ──────────────────────────────────────
  'CONTRACT FOR SIGNING': 'CONTRAT À SIGNER',
  'Service Provider': 'Fournisseur de services',
  'Full Contract — Please Read Before Signing': 'Contrat complet — Veuillez lire avant de signer',
  '✓ Contract read': '✓ Contrat lu',
  '↓ Scroll to the bottom to unlock signing': '↓ Faites défiler jusqu’en bas pour déverrouiller la signature',
  'Payment Summary': 'Sommaire des paiements',
  Subtotal: 'Sous-total',
  'On Signing (40%)': 'À la signature (40 %)',
  'Job Start (40%)': 'Début des travaux (40 %)',
  'Completion (20%)': 'Achèvement (20 %)',
  'Due upon Signing (100%)': 'Dû à la signature (100 %)',
  'Due Upon Signing (100%)': 'Dû à la signature (100 %)',
  'Service Provider Signature': 'Signature du fournisseur de services',
  'Your Signature': 'Votre signature',
  'Date Signed': 'Date de signature',
  'Full Name (typed signature)': 'Nom complet (signature tapée)',
  'Type your full name here...': 'Saisissez votre nom complet ici…',
  'Sign here with your mouse or finger': 'Signez ici avec la souris ou le doigt',
  'Upload a photo or scan of your signature (PNG, JPG)':
    'Téléversez une photo ou une numérisation de votre signature (PNG, JPG)',
  Clear: 'Effacer',
  'Submitting...': 'Envoi en cours…',
  'Submit Signed Contract': 'Soumettre le contrat signé',
  'Please confirm you have read the contract above before signing.':
    'Veuillez confirmer que vous avez lu le contrat ci-dessus avant de signer.',
  'Contract not found.': 'Contrat introuvable.',
  'Contract Signed!': 'Contrat signé !',
  'Something went wrong while submitting. Please try again.':
    'Une erreur est survenue lors de l’envoi. Veuillez réessayer.',

  // ── SMS access-code gate on the contract link ──────────────────────────
  'Verify your contract access': 'Vérifiez l’accès à votre contrat',
  'Access code': 'Code d’accès',
  'A new code can be requested once this one expires.':
    'Un nouveau code peut être demandé une fois celui-ci expiré.',
};

/** French wording for one label, or the label itself when none was reviewed. */
export function labelFr(value) {
  if (value == null) return value;
  const text = String(value).trim();
  return FR_LABELS[text] ?? FR_QUOTE_LABELS[text] ?? FR_DASHBOARD_LABELS[text] ?? FR_LEADS_LABELS[text] ?? value;
}

/**
 * Translate a counted phrase: pick the singular or plural English sentence from
 * the table (each holding a {n} placeholder) and fill the count in.
 */
export function labelCount(labelFn, count, one, many) {
  return String(labelFn(count === 1 ? one : many)).replace('{n}', count);
}

/** Translate a label and fill its named {placeholders} from `vars`. */
export function labelVars(labelFn, text, vars = {}) {
  return Object.entries(vars).reduce(
    (out, [key, value]) => out.split(`{${key}}`).join(String(value)),
    String(labelFn(text)),
  );
}

/** Whether this label has reviewed French wording. */
export function hasLabelFr(value) {
  if (value == null) return false;
  const text = String(value).trim();
  return (
    Object.prototype.hasOwnProperty.call(FR_LABELS, text) ||
    Object.prototype.hasOwnProperty.call(FR_QUOTE_LABELS, text) ||
    Object.prototype.hasOwnProperty.call(FR_DASHBOARD_LABELS, text) ||
    Object.prototype.hasOwnProperty.call(FR_LEADS_LABELS, text)
  );
}