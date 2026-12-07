/**
 * Reviewed English → Canadian French wording for the Leads page.
 *
 * The leads list, its filter bar, the action-item cards and the analytics,
 * regions and calendar views write their labels directly in the markup. Rather
 * than wrapping each one in a dotted key, the wording lives here once and the
 * page's DOM translation pass looks it up by the English text it already shows.
 *
 * Rules: keys are the EXACT English text rendered today (trimmed); values are
 * display text only — nothing stored, priced or used as an identifier. Status,
 * province and city values are data and are left as they are.
 */
export const FR_LEADS_LABELS = {
  // ── Page header, buttons ───────────────────────────────────────────────
  Leads: 'Prospects',
  'No leads found': 'Aucun prospect trouvé',
  'Delete this lead?': 'Supprimer ce prospect?',
  'This will permanently remove the lead and all quotes tied to it, and cannot be undone. Are you sure?':
    'Ceci supprimera définitivement le prospect et toutes les soumissions liées, sans possibilité de retour. Voulez-vous continuer?',
  'Quote Created!': 'Soumission créée!',
  'A quote has been created for this lead with its details filled in. What would you like to do next?':
    'Une soumission a été créée pour ce prospect avec ses renseignements. Que voulez-vous faire ensuite?',
  'Build Quote': 'Créer la soumission',
  'Load from Template': 'Charger depuis un modèle',
  'Maybe Later': 'Plus tard',
  'Edit Lead': 'Modifier le prospect',
  'Add Lead': 'Ajouter un prospect',
  Cancel: 'Annuler',
  Clear: 'Effacer',
  'Clear filters': 'Effacer les filtres',
  'Clear selection': 'Effacer la sélection',
  'Delete selected': 'Supprimer la sélection',
  'Funnel filter:': 'Filtre d’entonnoir :',
  'Open Leads (unquoted)': 'Prospects ouverts (non soumissionnés)',
  'Quoted, Not Sold': 'Soumissionnés, non vendus',
  'Lost leads': 'Prospects perdus',

  // ── Filter bar ────────────────────────────────────────────────────────
  'Global filters — applied to all views': 'Filtres globaux — appliqués à toutes les vues',
  'Search by customer name, lead #, Booking ID or phone...':
    'Rechercher par nom du client, no de prospect, no de réservation ou téléphone…',
  'Search leads, stores, reps…': 'Rechercher des prospects, magasins, représentants…',
  'Lead Type': 'Type de prospect',
  'All Lead Types': 'Tous les types de prospect',
  'All lead types': 'Tous les types de prospect',
  'Renovation Type': 'Type de rénovation',
  'All Renovation Types': 'Tous les types de rénovation',
  'All Reps': 'Tous les représentants',
  'All Regions': 'Toutes les régions',
  'No activity 48h+': 'Aucune activité 48 h+',
  'Show only leads with no activity in the last 48 hours':
    'Afficher seulement les prospects sans activité depuis 48 heures',
  Showing: 'Affichage de',
  'leads matching your filters': 'prospects correspondant à vos filtres',
  'lead matching your filters': 'prospect correspondant à vos filtres',
  Show: 'Afficher',
  Hide: 'Masquer',
  'Show less': 'Afficher moins',

  // ── Table ─────────────────────────────────────────────────────────────
  'Lead ID': 'No de prospect',
  Customer: 'Client',
  Contact: 'Contact',
  Store: 'Magasin',
  Assigned: 'Assigné',
  Origin: 'Origine',
  Created: 'Créé',
  Notes: 'Notes',
  Actions: 'Actions',
  'Missing info': 'Information manquante',
  'Quote:': 'Soumission :',
  'Rep:': 'Rep :',

  // ── Action items & activities ─────────────────────────────────────────
  'Action Items & Activities': 'Tâches et activités',
  'Action Items': 'Tâches',
  'Overdue Follow-ups': 'Relances en retard',
  'Upcoming Follow-ups': 'Relances à venir',
  Date: 'Date',
  'Notes (optional)...': 'Notes (facultatif)…',
  'Dismiss 30 days': 'Masquer 30 jours',
  'Snooze 24h': 'Reporter 24 h',
  'Dismissed for 30 days': 'Masqué pour 30 jours',
  'Snoozed 24h': 'Reporté 24 h',
  Today: 'Aujourd’hui',
  Tomorrow: 'Demain',
  New: 'Nouveau',
  Call: 'Appel',
  Text: 'Texto',
  Email: 'Courriel',
  'Log Call': 'Consigner l’appel',
  'Save Call': 'Enregistrer l’appel',
  Schedule: 'Planifier',
  'Follow up with customer': 'Faire un suivi avec le client',
  'Follow-up scheduled': 'Suivi planifié',
  'Follow-up': 'Suivi',
  Note: 'Note',
  'New lead needs first contact': 'Nouveau prospect à contacter',
  'Pending lead going cold': 'Prospect en attente qui refroidit',
  'No quote created yet': 'Aucune soumission créée',
  'No sales rep assigned': 'Aucun représentant assigné',
  'Site visit TODAY': 'Visite du site AUJOURD’HUI',
  'Site visit TOMORROW': 'Visite du site DEMAIN',
  'Site Visit Date': 'Date de la visite',
  'Lead unassigned': 'Prospect non assigné',
  Unassigned: 'Non assigné',
  'No address': 'Aucune adresse',
  Cancelled: 'Annulé',
  'Call logged': 'Appel consigné',
  'Phone call logged': 'Appel téléphonique consigné',

  // ── Summary card ──────────────────────────────────────────────────────
  'Leads Summary': 'Sommaire des prospects',
  'Click to generate leads summary': 'Cliquez pour générer le sommaire des prospects',
  'Refresh summary': 'Actualiser le sommaire',
  'Unable to generate summary. Please try again.':
    'Impossible de générer le sommaire. Veuillez réessayer.',

  // ── Analytics view ────────────────────────────────────────────────────
  'Total Leads': 'Total des prospects',
  'Conversion Rate': 'Taux de conversion',
  'Conv. Rate': 'Taux de conv.',
  Converted: 'Converti',
  'Active Pipeline': 'Pipeline actif',
  'Leads by Status': 'Prospects par statut',
  'Leads by Region': 'Prospects par région',
  'Leads by Renovation Type': 'Prospects par type de rénovation',
  'Monthly Lead Volume (Last 6 Months)': 'Volume mensuel de prospects (6 derniers mois)',
  'Rep Performance': 'Rendement des représentants',
  Rep: 'Représentant',
  'Leads by Sales Rep': 'Prospects par représentant',
  'Distribution across your team': 'Répartition dans votre équipe',

  // ── Regions view ──────────────────────────────────────────────────────
  'Region Heatmap': 'Carte thermique des régions',
  'Store / Region Breakdown': 'Répartition par magasin / région',
  Region: 'Région',
  'Win Rate': 'Taux de réussite',
  'Sold Value': 'Valeur vendue',
  Open: 'Ouvert',
  Won: 'Gagné',
  Conv: 'Conv.',
  'Filter by rep:': 'Filtrer par représentant :',
  'All reps': 'Tous les représentants',
  'No regional data': 'Aucune donnée régionale',
  'No store data': 'Aucune donnée de magasin',
  'Cell shade scales with column intensity':
    'L’intensité de la cellule suit l’intensité de la colonne',

  // ── Calendar view ─────────────────────────────────────────────────────
  'Upcoming (Next 14 Days)': 'À venir (14 prochains jours)',
  'No activities scheduled for this day.': 'Aucune activité prévue ce jour.',
  'Calendar Event': 'Événement au calendrier',

  // ── Charts, ranges and remaining list wording ─────────────────────────
  Month: 'Mois',
  Week: 'Semaine',
  'Open Pipeline': 'Pipeline ouvert',
  'Site Visit Scheduled': 'Visite du site planifiée',
  'Phone Call': 'Appel téléphonique',
  'Online Materials Ordered': 'Matériaux commandés en ligne',
  Unknown: 'Inconnu',
  'Unknown Lead': 'Prospect inconnu',
  'Not enough sold data': 'Données de vente insuffisantes',
  Overloaded: 'Surchargé',
  Strong: 'Solide',
  'Under-performing': 'Sous-performant',
  'Export PDF': 'Exporter en PDF',
  'Save Changes': 'Enregistrer les modifications',
  'Preparing…': 'Préparation…',
};