/**
 * Canadian French wording for the Material AFS panel.
 *
 * The panel's wording is written directly in its markup (side panel, the AFS
 * configurator, its row editors, the contingency control and the consultant
 * guide), so the reviewed French lives here once and each screen looks it up by
 * the English text it already shows.
 *
 * Rules:
 *  - Keys are the EXACT English text rendered today (trimmed), apart from
 *    `{token}` placeholders for values interpolated at render time.
 *  - Display text only. Nothing here is stored, priced or matched — saved values
 *    (material names, SKUs, statuses, categories) are never translated.
 *  - Terminology follows the app's French: soumission (quote), poste (line
 *    item), avenant (add-on contract), provision (allowance).
 */
import { useCallback } from 'react';
import { useLanguage } from '@/lib/LanguageContext';

export const AFS_FR = {
  // ── Material AFS side panel ─────────────────────────────────────────────
  'Material AFS': 'AFS matériaux',
  'AFS Summary': 'Sommaire AFS',
  'Current AFS': 'AFS actuel',
  ' (credit)': ' (crédit)',
  'AFS Add-on': 'Avenant AFS',
  'No AFS adjustments yet. Click': 'Aucun ajustement AFS pour le moment. Cliquez sur',
  'to capture price-after-signing adjustments against the original material lines.':
    'pour consigner les ajustements de prix après signature sur les postes de matériaux originaux.',
  'Configure AFS': "Configurer l'AFS",
  'Update AFS': "Mettre à jour l'AFS",
  'AFS Locked': 'AFS verrouillé',
  'AFS contract is sold and locked — admins can still edit.':
    'Le contrat AFS est vendu et verrouillé — les admins peuvent encore le modifier.',
  'AFS contract is sold and locked — admins can still edit':
    'Le contrat AFS est vendu et verrouillé — les admins peuvent encore le modifier',
  'Create New AFS Add-on': 'Créer un nouvel avenant AFS',
  'Add-Ons': 'Avenants',
  'Add-ons subtotal:': 'Sous-total des avenants :',
  'No add-ons yet.': 'Aucun avenant pour le moment.',
  'Delete this add-on?': 'Supprimer cet avenant?',
  'Untitled': 'Sans titre',
  '. This permanently removes the add-on quote and all its line items.':
    ". Cela supprime définitivement la soumission de l'avenant et tous ses postes.",
  'Deleting…': 'Suppression…',
  'Yes, delete': 'Oui, supprimer',
  'View': 'Voir',
  'Delete': 'Supprimer',
  'Delete add-on': "Supprimer l'avenant",
  'AFS / Material Details': 'Détails AFS / matériaux',
  'AFS (price-after-signing) adjustments are managed in the AFS Configurator, which mirrors the original material lines and computes per-line deltas. Use':
    "Les ajustements AFS (prix après signature) se gèrent dans le configurateur AFS, qui reprend les postes de matériaux originaux et calcule l'écart par poste. Utilisez",
  'above to open it.': 'ci-dessus pour l’ouvrir.',
  'Customer Add-Ons are separate from AFS adjustments — they are new charges, not price corrections.':
    "Les avenants clients sont distincts des ajustements AFS — ce sont de nouvelles facturations, pas des corrections de prix.",
  'Failed to delete add-on: ': "Échec de la suppression de l'avenant : ",
  'Unknown error': 'Erreur inconnue',

  // ── AFS configurator — header, banners, footer ──────────────────────────
  'AFS Add-on Configurator': "Configurateur d'avenant AFS",
  'Help': 'Aide',
  'How to use the AFS configurator': 'Comment utiliser le configurateur AFS',
  'Clear All': 'Tout effacer',
  'Remove all AFS adjustments and start over': 'Retirer tous les ajustements AFS et recommencer',
  'Δ Subtotal': 'Sous-total Δ',
  'Original Total': 'Total original',
  'Cost Difference': 'Différence de coût',
  'pre-tax': 'avant taxes',
  'Final Add-on Total': "Total final de l'avenant",
  'Service pricing shown': 'Prix des services affichés',
  'Service pricing hidden': 'Prix des services masqués',
  'Show or hide service pricing on the AFS contract (material pricing always shows)':
    "Afficher ou masquer le prix des services sur le contrat AFS (le prix des matériaux s'affiche toujours)",
  'Unsaved': 'Non enregistré',
  'Unsaved changes': 'Modifications non enregistrées',
  'Saving draft…': 'Enregistrement du brouillon…',
  'Draft saved': 'Brouillon enregistré',
  'Total': 'Total',
  'Filter services & materials': 'Filtrer services et matériaux',
  'Create Add-on / Credit': 'Créer un avenant / crédit',
  'Add-on / Credit': 'Avenant / crédit',
  'Updating AFS Add-on...': "Mise à jour de l'avenant AFS…",
  'Creating AFS Add-on...': "Création de l'avenant AFS…",
  'Update AFS Add-on': "Mettre à jour l'avenant AFS",
  'Create AFS Add-on': "Créer l'avenant AFS",

  // ── AFS configurator — sections ─────────────────────────────────────────
  'Services': 'Services',
  'Material': 'Matériaux',
  'Collapse': 'Réduire',
  'Expand': 'Développer',
  'No services on this quote — add one below.': 'Aucun service sur cette soumission — ajoutez-en un ci-dessous.',
  'No services match "{q}".': 'Aucun service ne correspond à « {q} ».',
  'No material lines on this quote — add one below.':
    'Aucun poste de matériau sur cette soumission — ajoutez-en un ci-dessous.',
  'No lines match "{q}".': 'Aucun poste ne correspond à « {q} ».',
  'Add from Catalog': 'Ajouter du catalogue',
  'Custom line': 'Poste personnalisé',
  'Add Add-on Item': "Ajouter un article d'avenant",

  // ── AFS configurator — contract notes preview ───────────────────────────
  'Contract notes preview · what changed': 'Aperçu des notes du contrat · ce qui a changé',
  'No contract notes yet — adjustments will appear here as you make changes.':
    'Aucune note de contrat pour le moment — les ajustements apparaîtront ici au fil de vos modifications.',
  'Price changes ({n})': 'Changements de prix ({n})',
  'Added ({n})': 'Ajoutés ({n})',
  'Removed ({n})': 'Retirés ({n})',
  'Service changes ({n})': 'Changements de services ({n})',
  'Services added ({n})': 'Services ajoutés ({n})',
  'Services removed ({n})': 'Services retirés ({n})',
  'Name: "{from}"→"{to}"': 'Nom : « {from} »→« {to} »',
  'SKU: "{from}"→"{to}"': 'SKU : « {from} »→« {to} »',
  'Description changed': 'Description modifiée',
  'Qty: {from} → {to}': 'Qté : {from} → {to}',
  'Credit -${credit} → Charge +${charge} (net {net})':
    'Crédit -{credit} $ → Facturation +{charge} $ (net {net})',
  'Added · Qty {qty} @ ${price}': 'Ajouté · Qté {qty} @ {price} $',
  'Removed · credit back': 'Retiré · crédité au client',
  'Adjusted · Original ${orig} → AFS ${afs}': 'Ajusté · Original {orig} $ → AFS {afs} $',
  'Added service · Qty {qty} @ ${price}': 'Service ajouté · Qté {qty} @ {price} $',
  'Removed service · credit back': 'Service retiré · crédité au client',

  // ── AFS configurator — removed lists ────────────────────────────────────
  'Removed materials ({n}) — credited back': 'Matériaux retirés ({n}) — crédités au client',
  'Removed services ({n}) — credited back': 'Services retirés ({n}) — crédités au client',
  'Restore': 'Rétablir',

  // ── AFS configurator — confirmations and messages ───────────────────────
  'Clear all AFS adjustments?': 'Effacer tous les ajustements AFS?',
  'Every AFS sold price has been removed. Saving will clear the existing add-on contract and remove all recorded adjustments.':
    "Tous les prix vendus AFS ont été retirés. L'enregistrement effacera le contrat de l'avenant existant et supprimera tous les ajustements consignés.",
  'Clear add-on': "Effacer l'avenant",
  'This removes every AFS adjustment':
    "Cela supprime chaque ajustement AFS",
  ' — including the ones already saved on this add-on —':
    " — y compris ceux déjà enregistrés sur cet avenant —",
  ' and resets the configurator to the original contract so you can start over. This cannot be undone.':
    " et remet le configurateur au contrat original pour recommencer. Cette action est irréversible.",
  'Yes, clear all': 'Oui, tout effacer',
  'All AFS adjustments cleared.': 'Tous les ajustements AFS ont été effacés.',
  'Failed to clear AFS adjustments: ': "Échec de l'effacement des ajustements AFS : ",
  'Failed to create AFS add-on: ': "Échec de la création de l'avenant AFS : ",
  'Cannot create AFS add-on — missing fields': "Impossible de créer l'avenant AFS — champs manquants",
  'Nothing to save — add a line or set an AFS sold unit price.':
    'Rien à enregistrer — ajoutez un poste ou entrez un prix unitaire vendu AFS.',
  'Failed': 'Échec',

  // Pre-flight validation wording (toast descriptions)
  'material name': 'nom du matériau',
  'quantity': 'quantité',
  'AFS sold unit price': 'prix unitaire vendu AFS',
  'service name': 'nom du service',
  'line item name': 'nom du poste',
  'unit price': 'prix unitaire',
  'Row {n}': 'Poste {n}',
  'Service {name}': 'Service {name}',
  'Custom item {name}': 'Article personnalisé {name}',

  // ── Material line editor ────────────────────────────────────────────────
  'Add-on': 'Avenant',
  'Customer Supplied': 'Fourni par le client',
  'SKU: {sku}': 'SKU : {sku}',
  'Qty {qty}': 'Qté {qty}',
  'Unit Price': 'Prix unitaire',
  'Allowance': 'Provision',
  'AFS ${price} / unit': 'AFS {price} $ / unité',
  'Change': 'Modifier',
  'Remove': 'Retirer',
  'Remove this material and credit it back to the customer':
    'Retirer ce matériau et le créditer au client',
  'Remove this added line': 'Retirer ce poste ajouté',
  'Credit this material back to the customer': 'Créditer ce matériau au client',
  'Collapse (keep edits)': 'Réduire (conserver les modifications)',
  'Material Title': 'Nom du matériau',
  'Quantity': 'Quantité',
  'Add-on Unit Price': "Prix unitaire de l'avenant",
  'AFS Sold Unit Price': 'Prix unitaire vendu AFS',
  'Cost difference': 'Différence de coût',
  'enter AFS unit price': 'entrer le prix unitaire AFS',
  'Save': 'Enregistrer',
  'Cancel': 'Annuler',

  // ── Service line editor ─────────────────────────────────────────────────
  'Added': 'Ajouté',
  'Custom · {status}': 'Personnalisé · {status}',
  'Approved': 'Approuvé',
  'Pending approval': "En attente d'approbation",
  'Rejected': 'Rejeté',
  'Custom': 'Personnalisé',
  'Unit ${price} / unit': 'Unitaire {price} $ / unité',
  'Credit to Customer': 'Créditer au client',
  'Credit this service back to the customer': 'Créditer ce service au client',
  'Remove this added service': 'Retirer ce service ajouté',
  'Line Item': 'Poste',
  'Enter custom line item name': 'Entrer le nom du poste personnalisé',
  'Describe this line item...': 'Décrire ce poste…',
  'Addition total': "Total de l'ajout",
  'Line Item Name': 'Nom du poste',
  'Custom line item name': 'Nom du poste personnalisé',
  'Original ${orig} → AFS ${afs}': 'Original {orig} $ → AFS {afs} $',
  'Original ${orig}': 'Original {orig} $',
  'enter AFS price': 'entrer le prix AFS',

  // ── Contingency control ─────────────────────────────────────────────────
  'Internal contingency price. Not shown on the AFS quote or contract, and not included in its totals.':
    "Prix de contingence interne. Non affiché sur la soumission ni sur le contrat AFS et non inclus dans ses totaux.",
  'Add contingency price': 'Ajouter un prix de contingence',
  'Contingency': 'Contingence',
  'internal': 'interne',
  'Off': 'Désactivé',
  'Contingency amount': 'Montant de la contingence',

  // ── Consultant guide chrome ─────────────────────────────────────────────
  'Consultant guide': 'Guide du consultant',
  'Using the AFS Configurator': 'Utiliser le configurateur AFS',
  'Close': 'Fermer',
  'This is the full walkthrough for consultants: how a change order is built, how materials and services are adjusted, and how to read the numbers before you save.':
    "Voici le guide complet pour les consultants : comment un changement est bâti, comment les matériaux et les services sont ajustés, et comment lire les chiffres avant d'enregistrer.",
  'Watch out for': 'Attention à',
  'Press Esc to close this guide.': 'Appuyez sur Échap pour fermer ce guide.',
  'Got it': 'Compris',
};

/** The consultant guide's long-form walkthrough, in Canadian French. */
export const AFS_GUIDE_FR = {
  sections: [
    {
      title: '1. À quoi sert cet écran',
      items: [
        "Un avenant AFS est un changement apporté à un contrat déjà vendu. Il consigne ce qui a changé après la vente et ce qui est facturé ou crédité au client.",
        "Il ne réécrit jamais le contrat original. Le poste original est crédité au complet et la nouvelle valeur est facturée au complet, de sorte que le contrat présente un crédit clair et une facturation claire.",
        "L'avenant reste interne jusqu'à ce que vous envoyiez son contrat depuis l'aperçu AFS. Rien ne se rend au client depuis cet écran.",
      ],
    },
    {
      title: '2. Ouvrir le configurateur',
      items: [
        "Depuis une soumission vendue dans le générateur de soumissions, cliquez sur « AFS matériaux/avenant/crédits ». Le configurateur s'ouvre avec les postes de matériaux et de services de ce contrat.",
        "Le mode mise à jour modifie l'avenant qui existe déjà et conserve ses ajustements enregistrés.",
        "Lorsqu'un avenant est vendu, « Créer un nouvel avenant AFS » démarre un nouveau changement au lieu de modifier celui qui est verrouillé.",
      ],
    },
    {
      title: '3. Matériaux',
      items: [
        'Développez la section Matériaux. Chaque poste de matériau du contrat vendu est listé avec sa quantité et son prix unitaire.',
        "« Modifier » ouvre l'éditeur du poste : nom du matériau, SKU, description, quantité et prix unitaire vendu AFS. Enregistrer conserve vos modifications; Annuler remet le poste tel quel.",
        'Le champ Nom du matériau est un sélecteur avec recherche. Choisir un matériau du catalogue remplit automatiquement son SKU, sa description et son prix unitaire.',
        "Les matériaux que vous avez enregistrés vous-même apparaissent en tête de liste avec l'étiquette « Les miens » (voir la section 4).",
        "Modifier un poste vendu ouvre volontairement un formulaire de remplacement vide : entrez le matériau de remplacement et son prix, l'original est crédité automatiquement.",
        "« Ajouter un article d'avenant » ajoute un matériau entièrement nouveau, facturé au complet.",
        "« Retirer » sur un poste vendu le crédite au client au complet. Les postes retirés sont listés plus bas avec une action « Rétablir ».",
      ],
    },
    {
      title: '4. Enregistrer vos propres matériaux',
      items: [
        "Ouvrez le sélecteur Nom du matériau, tapez le nom du matériau, puis choisissez « Ajouter … à mes matériaux » au bas de la liste.",
        "Ajoutez un SKU et un prix unitaire si vous le souhaitez, puis cliquez sur « Enregistrer dans mes matériaux ». L'entrée est enregistrée dans votre liste privée et appliquée au poste en cours.",
        "Vos matériaux sont privés à votre compte, apparaissent avec l'étiquette « Les miens » dans le sélecteur et ne modifient jamais le catalogue partagé.",
        "Enregistrer le même nom de nouveau met à jour cette entrée au lieu de créer un doublon.",
      ],
    },
    {
      title: '5. Services',
      items: [
        "« Ajouter un service » ajoute de la portée et la facture au complet; seuls le nom du poste, le prix et la quantité comptent pour le changement.",
        "« Retirer » sur un service vendu le crédite; « Rétablir » le remet en place.",
        "Un poste personnalisé doit avoir un nom et un prix unitaire positif, et il passe par l'approbation d'un admin avant d'être définitif.",
      ],
    },
    {
      title: '6. Lire les chiffres',
      items: [
        'La bannière compare le total original et la différence de coût : le total avant taxes de tout ce que vous avez modifié, ajouté ou crédité.',
        "Chaque poste de matériau modifié affiche une étiquette « AFS $/unité » avec la différence de coût de ce poste.",
        "Le bloc « Aperçu des notes du contrat · ce qui a changé » liste chaque ajustement poste par poste. C'est exactement ce qui s'imprime sur le contrat de l'avenant : lisez-le avant d'enregistrer.",
        "« Prix des services affichés / masqués » détermine si le prix des services s'imprime sur le contrat du client. Le prix des matériaux s'affiche toujours.",
        "La contingence est interne seulement. Elle n'est jamais ajoutée au total de l'avenant et n'apparaît jamais sur le contrat du client.",
      ],
    },
    {
      title: '7. Brouillons et enregistrement',
      items: [
        "Votre travail est enregistré automatiquement comme brouillon privé pendant la modification : un rafraîchissement ou un changement d'appareil ne le perd pas. « Modifications non enregistrées » signifie que le brouillon n'a pas encore été validé sur l'avenant.",
        "Ctrl/Cmd + S (ou le bouton vert) crée ou met à jour l'avenant, efface le brouillon et ouvre l'aperçu de l'avenant.",
        "Tout effacer supprime chaque ajustement, y compris ceux déjà enregistrés sur l'avenant, et remet l'écran au contrat original. Cette action est irréversible.",
      ],
    },
  ],
  cautions: [
    "Un avenant AFS vendu ou payé au complet est verrouillé : les consultants ne peuvent pas le modifier, seuls les admins peuvent passer outre.",
    "Ne retirez pas un poste pour le rajouter ensuite simplement afin de changer son prix. Modifiez plutôt le poste pour que le contrat présente un crédit et une facturation, pas deux changements.",
    "Tout effacer est permanent pour les avenants enregistrés. Vérifiez l'aperçu des notes du contrat avant de l'utiliser.",
  ],
};

/**
 * Look up the French wording for one AFS panel label. Anything without an entry
 * falls through unchanged (saved values, catalog names, SKUs, numbers).
 */
export function afsLabel(text, isFrench, params) {
  if (!text) return text;
  const out = isFrench ? AFS_FR[text] ?? text : text;
  if (!params) return out;
  return out.replace(/\{(\w+)\}/g, (m, key) => (params[key] != null ? String(params[key]) : m));
}

/** `tx('Some label')` inside the AFS screens — French only in Quebec + French. */
export function useAfsLabels() {
  const { isFrench } = useLanguage();
  // Stable per language so it can sit in a useMemo/useCallback dependency list
  // without invalidating the memo on every render.
  return useCallback((text, params) => afsLabel(text, isFrench, params), [isFrench]);
}