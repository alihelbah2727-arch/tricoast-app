/**
 * Reviewed English → Canadian French wording for the Dashboard.
 *
 * The dashboard's own KPIs already read from the key dictionary in
 * translations.js, but its cards, charts, calendar, pipeline, job search and
 * briefing write their labels directly in the markup. Rather than wrapping each
 * one in a dotted key, the wording lives here once and the dashboard's DOM
 * translation pass looks it up by the English text it already shows.
 *
 * Rules: keys are the EXACT English text rendered today (trimmed); values are
 * display text only — nothing stored, priced or used as an identifier.
 */
export const FR_DASHBOARD_LABELS = {
  // ── Shared controls (hero buttons, date-range pills) ───────────────────
  Today: 'Aujourd’hui',
  Calendar: 'Calendrier',
  'Last 7 Days': '7 derniers jours',
  MTD: 'Mois à date',
  QTD: 'Trimestre à date',
  YTD: 'Année à date',
  'LY-MTD': 'Mois à date (an dernier)',
  'LY-QTD': 'Trimestre à date (an dernier)',
  'LY-YTD': 'Année à date (an dernier)',
  Custom: 'Personnalisé',
  to: 'au',

  // ── Charts ────────────────────────────────────────────────────────────
  'Revenue Trend': 'Tendance des revenus',
  'Lead Intake Trend': 'Tendance des pistes entrantes',
  'Pipeline by Status': 'Pipeline par statut',
  Revenue: 'Revenu',
  'Sold Leads': 'Pistes vendues',
  'New Leads': 'Nouvelles pistes',
  'active leads': 'pistes actives',
  'No active leads.': 'Aucune piste active.',
  'last 6 months': '6 derniers mois',

  // ── Upcoming schedule ─────────────────────────────────────────────────
  'Upcoming Schedule': 'Horaire à venir',
  'No upcoming job starts or site visits.':
    'Aucun début de chantier ni visite à venir.',
  Tomorrow: 'Demain',
  'Job Start': 'Début des travaux',
  'Site Visit': 'Visite sur place',
  'Lead Site Visit': 'Visite de piste',

  // ── Pipeline view ─────────────────────────────────────────────────────
  'Pipeline Jobs': 'Chantiers au pipeline',
  'Pipeline (Sold)': 'Pipeline (vendues)',
  'Projected Revenue': 'Revenu prévu',
  'Pending Approvals': 'Approbations en attente',
  'Pipeline — Payment 1 & 2 Collected':
    'Pipeline — paiements 1 et 2 perçus',
  'No sold jobs in the pipeline (Payment 1 & 2 collected, Payment 3 not yet collected).':
    'Aucun chantier vendu dans le pipeline (paiements 1 et 2 perçus, paiement 3 pas encore perçu).',

  // ── Finance at a glance ───────────────────────────────────────────────
  'At a Glance': 'En un coup d’œil',
  'Sold Revenue': 'Revenu vendu',
  'Outstanding Payments': 'Paiements en attente',
  'Commissions Payable': 'Commissions à payer',
  'Pending PO Approvals': 'Approbations de BC en attente',
  'Collected Payments': 'Paiements perçus',
  'Verified & banked': 'Vérifiés et déposés',
  'Avg Margin': 'Marge moyenne',
  'Total PO Value': 'Valeur totale des BC',
  'Declined Payments': 'Paiements refusés',
  'Needs approval': 'Approbation requise',
  'All clear': 'Tout est en ordre',
  'Needs reprocessing': 'À retraiter',
  'None declined': 'Aucun refus',

  // ── Job search ────────────────────────────────────────────────────────
  'Job Timeline': 'Échéancier du chantier',
  'Job Search': 'Recherche de chantiers',
  'Search by customer, quote #, rep, type...':
    'Rechercher par client, no de soumission, conseiller, type…',
  'All Reps': 'Tous les conseillers',
  'All Regions': 'Toutes les régions',
  'All Reno Types': 'Tous les types de rénovation',
  'Sort results by': 'Trier les résultats par',
  'View job details': 'Voir les détails du chantier',
  "Open this job's Gantt schedule": 'Ouvrir l’échéancier Gantt de ce chantier',
  'No active sold jobs.': 'Aucun chantier vendu actif.',
  'No items to display.': 'Aucun élément à afficher.',
  Overdue: 'En retard',
  'Attention Required': 'Attention requise',

  // ── AI briefing ───────────────────────────────────────────────────────
  'AI Briefing': 'Résumé IA',
  'Your dashboard, summarized': 'Votre tableau de bord, résumé',
  'Summarizing…': 'Résumé en cours…',
  Refresh: 'Actualiser',
  "Couldn't generate briefing right now. Click refresh to try again.":
    'Impossible de générer le résumé pour le moment. Cliquez sur Actualiser pour réessayer.',
  'Nothing to brief yet — add data to the dashboard to get a summary.':
    'Rien à résumer pour l’instant — ajoutez des données au tableau de bord pour obtenir un résumé.',

  // ── Project manager dashboard ─────────────────────────────────────────
  'Project Manager Dashboard': 'Tableau de bord du chargé de projet',
  'My Active Jobs': 'Mes chantiers actifs',
  'Jobs Without Start Date': 'Chantiers sans date de début',
  'Scope Changes Pending': 'Changements de portée en attente',
  'Contractor Acceptance': 'Acceptation des entrepreneurs',
  'Quick Access': 'Accès rapide',
  'Project Manager & Ops Dashboard':
    'Tableau de bord chargé de projet et opérations',
  'Your jobs & project progress': 'Vos chantiers et l’avancement des projets',
  'Rough Materials Advisor': 'Conseiller matériaux bruts',
  'AI rough materials generation': 'Génération IA des matériaux bruts',
  'Master Calendar': 'Calendrier maître',
  'Project timeline & installs': 'Échéancier des projets et installations',
  Messages: 'Messages',
  'Mentions & job discussions': 'Mentions et discussions de chantier',
  Support: 'Soutien',
  'Get help & report issues': 'Obtenir de l’aide et signaler un problème',
  'My Profile': 'Mon profil',
  'Account & preferences': 'Compte et préférences',
  'AI Calling': 'Appels IA',
  'Track your AI lead calls and queue':
    'Suivez vos appels IA de pistes et la file d’attente',

  // ── Remaining KPI labels and card sub-lines ────────────────────────────
  'Flagged Docs': 'Documents signalés',
  'Incomplete POs': 'BC incomplets',
  'New Leads Today': 'Nouvelles pistes aujourd’hui',
  'New Quotes': 'Nouvelles soumissions',
  'Quotes Pending': 'Soumissions en attente',
  'Site Visits Today': 'Visites sur place aujourd’hui',
  'Sold This Week': 'Vendues cette semaine',
  'Total Sold': 'Total vendu',
  'Week Revenue': 'Revenu de la semaine',
  'Search by name, #, region, rep…':
    'Rechercher par nom, no, région, conseiller…',
  'Updates in real time': 'Mise à jour en temps réel',
  'Needs scheduling': 'À planifier',
  'All scheduled': 'Tous planifiés',
  'After-sold notes updated': 'Notes après-vente mises à jour',
  'No changes flagged': 'Aucun changement signalé',
  'Awaiting acknowledgment': 'En attente d’accusé de réception',
  'All verified': 'Tous vérifiés',
  'Your assigned jobs, outstanding actions, and quick access to operations.':
    'Vos chantiers assignés, les actions en suspens et un accès rapide aux opérations.',
  'My Jobs at a Glance': 'Mes chantiers en un coup d’œil',
  'My Work': 'Mon travail',
  'Clear filter': 'Effacer le filtre',
  'What does everything on this page mean?':
    'Que signifie chaque élément de cette page ?',

  // ── Status chips shown in the dashboard's lists ────────────────────────
  New: 'Nouveau',
  'In Progress': 'En cours',
  'On Hold': 'En suspens',
  Pending: 'En attente',
  Sent: 'Envoyée',
  Sold: 'Vendue',
  'Sold Paid in Full': 'Vendue payée en totalité',
  Cancelled: 'Annulée',
};