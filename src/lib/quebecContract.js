// Quebec French "Proposition et entente d'installation" (Home Depot Services
// d'installation, RBQ 8259-1660-37). Frontend copy of base44/shared/quebecContract.ts
// (the backend PDF generator uses that one) — keep the two in sync.

import { sectionedRows } from '@/lib/quoteSectionsDisplay';
import { serviceQtyPrefix } from '@/lib/serviceQuantity';
import { renovationTotalsHtml } from '@/lib/quoteSectionTotals';

export const isQuebec = (region) => {
  if (!region) return false;
  const r = region.trim().toLowerCase();
  return ['quebec', 'québec', 'qc', 'montreal', 'montréal', 'quebec city', 'québec city'].includes(r);
};

const money = (n) =>
  new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD' }).format(parseFloat(n) || 0);

const esc = (s) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const getDesc = (s) =>
  s.description_fr || s.scope_description || s.description || s.labour_description || s.plumbing_description ||
  s.electrical_description || s.hvac_description || s.line_item_name || '';

const TERMS = [
  ['1. Autorisation.', 'Les termes « nous », « votre » et « vos » désignent le client mentionné à la présente Entente ainsi que des documents annexés, le cas échéant (collectivement, l\'Entente). Vous autorisez par la présente Home Depot ou ses mandataires : 1) à prendre les dispositions pour faire installer par un entrepreneur indépendant, titulaire des permis nécessaires là où la loi l\'exige (« l\'Installateur »), les produits indiqués dans la présente entente (« l\'Installation »); 2) à inspecter l\'Installation; et 3) à acquitter le solde exigible, le cas échéant, à l\'Installateur lorsque l\'Installation sera terminée, au moyen des sommes payées par vous à Home Depot.'],
  ['2. Renseignement sur l\'Installation.', 'Home Depot prendra les arrangements nécessaires afin que l\'Installateur procède à l\'Installation. L\'Installation se limite aux travaux décrits à la présente Entente et n\'inclut aucune modification aux installations électrique, de gaz ou de plomberie à moins d\'indication expresse dans le contrat. Toute autre installation de matériaux est exclue sauf si expressément prévue à la présente Entente. Home Depot ne fournit ni ne s\'occupe de fournir les services d\'architecture ou de génie et n\'effectue ni ne s\'occupe de fournir les services de contrôle structural. Vous comprenez et convenez que la date de commencement prévue à la présente Entente est une date approximative qui peut être modifiée. Home Depot et l\'Installateur déclinent toute responsabilité à l\'égard des délais d\'installation attribuables à l\'indisponibilité des matériaux, au retard d\'un fabricant, à l\'octroi d\'un prêt-rénovation ou à des modifications aux travaux demandés par vous ou prescrits par la loi, de même qu\'à l\'égard des délais résultant de renseignements ou de mesures incorrectes que vous avez fournis, de votre négligence, des cas de force majeure, des conditions climatiques, d\'un incendie, d\'une grève, d\'un conflit armé, d\'une réglementation gouvernementale ou de toute autre cause indépendante de la volonté de Home Depot ou de l\'Installateur.'],
  ['3. Responsabilités de l\'Installateur.', 'L\'Installateur effectuera l\'Installation dans les règles de l\'art et conformément à l\'ensemble des lois, des codes et des règlements applicables. L\'Installateur est seul tenu de l\'entreprendre ou de la terminer. L\'Installateur peut, à votre demande, effectuer des travaux additionnels afin de se conformer aux lois, aux codes ou aux règlements applicables, sous réserve de l\'obtention de votre approbation écrite préalable et de celle de Home Depot ainsi que du paiement d\'honoraires à acquitter à Home Depot. L\'Installateur ne fournit que les services d\'Installation seulement et sa responsabilité se limite à la garantie de l\'Installation décrite ci-dessous (voir la section « Garantie »).'],
  ['4. Vos Responsabilités.', 'Vous convenez de payer à Home Depot les frais convenus pour l\'Installation, conformément aux conditions de la commande. Toutefois, l\'Installateur et Home Depot ne sont pas tenus d\'effectuer l\'Installation si votre propriété est assujettie à des engagements ou à d\'autres restrictions susceptibles d\'y nuire. Vous convenez de donner à l\'Installateur accès aux lieux de l\'Installation durant les heures ouvrables et d\'assurer les accès nécessaires aux lieux de travail pendant les heures de travail. Vous convenez également de mettre à la disposition de l\'Installateur une salle de toilette et un lavabo, ou d\'assurer l\'accès à ces installations. Vous devez retirer tout meuble, objet ou matériel qui pourrait nuire à l\'Installation avant l\'arrivée de l\'Installateur. Les animaux de compagnie ne doivent pas se trouver dans les aires de travail. Vous convenez que vous êtes responsable des lieux, y compris des mineurs ou de toute personne âgée de moins de dix-huit (18) ans, et qu\'aucun mineur ne doit être laissé sans surveillance sur les lieux de travail pendant la présence de l\'Installateur. Vous convenez en outre de fournir une alimentation électrique et, s\'il y a lieu, l\'eau potable.'],
  ['5. Modifications.', 'Advenant une modification à la portée initiale de l\'Installation, vous, Home Depot et l\'Installateur êtes tenus de signer au préalable une demande de modification qui fera partie intégrante de la présente Entente. Toute demande de modification doit : i) énoncer clairement la portée de la modification; ii) préciser tous les coûts additionnels qui vous seront imputés, le cas échéant. L\'Installateur et Home Depot se réservent le droit de réclamer des frais additionnels si des anomalies ou autres impératifs retardent l\'Installation, comme par exemple, mais sans s\'y limiter, roc, racines ou autres obstacles semblables. Les conditions non apparentes à la date de la présente Entente ne sont pas couvertes. Home Depot et l\'Installateur peuvent, à leur discrétion, refuser une demande de modification. Si vous décidez de ne pas apporter aucune des modifications demandées, vous pourriez être tenu de payer des frais.'],
  ['6. Garantie et manutention.', 'Home Depot garantit la qualité d\'exécution de l\'Installation pendant un (1) an à compter de la date d\'achèvement. En ce qui concerne les toitures, parements, gouttières et fascias, cette garantie est de cinq (5) ans. Pour obtenir l\'exécution de la garantie mentionnée au présent contrat, vous devez vous adresser au bureau-chef de la province de Québec, aux coordonnées mentionnées à la première page. Home Depot s\'engage à réparer, sans frais, tout défaut attribuable à un défaut d\'exécution pendant la période de garantie applicable. Toutefois, la garantie de Home Depot ne couvre pas les dommages causés par un usage abusif, un nettoyage inapproprié, un dommage accidentel ou intentionnel, l\'expansion structurelle, la contraction ou la distorsion de votre propriété, les modifications ou changements postérieurs à l\'Installation, les installations ou réparations effectuées par d\'autres que Home Depot ou l\'Installateur, la détérioration de surface due à la pollution de l\'air, à l\'environnement marin, aux taches, à la moisissure ou aux champignons, les déformations causées par la chaleur excessive, craquements ou l\'accumulation de gaz ou d\'eau. Les matériaux, produits et équipements sont couverts exclusivement par la garantie du fabricant, le cas échéant. Cette garantie de la qualité d\'exécution de l\'Installation n\'est pas transférable.'],
  ['7. Paiement.', 'Il vous incombe de vous conformer à l\'ensemble des conditions de paiement établies par Home Depot. Si vous acquittez votre compte au moyen d\'une carte de crédit Home Depot, votre limite de crédit sera examinée 72 heures avant la date de commencement de l\'Installation. Si elle se révèle insuffisante, on vous appellera avant le début de l\'Installation pour déterminer avec vous une autre option de paiement. L\'Installateur n\'est pas tenu de commencer l\'Installation tant que la présente Entente n\'a pas été signée par les deux parties. Il est de votre entière responsabilité de payer Home Depot après la complétion et l\'inspection de l\'Installation.'],
  ['8. Taxe.', 'Le montant des taxes facturées dans la présente Entente est basé sur l\'information que vous avez transmise à Home Depot. Si cette information change, vous devrez remettre paiement à Home Depot de toute taxe additionnelle due à l\'entité gouvernementale appropriée en raison de ce changement.'],
  ['9. Retours.', 'Les retours de commandes spéciales sont assujettis à des frais de retour de VINGT-CINQ POUR CENT (25 %) du prix original de la commande. Les produits sur mesure tels que notamment cabinets, comptoirs, fenêtres, parements de fenêtres, planchers, toits ne peuvent être retournés et leur prix d\'achat n\'est pas remboursable. Vous devez produire la présente Entente lors du retour.'],
  ['10. Résiliation.', 'Advenant un manquement à vos obligations aux termes du présent contrat, Home Depot peut y mettre fin et demander paiement des frais en relation aux matériaux, à la main-d\'œuvre et aux services fournis jusqu\'au moment de la résiliation.'],
  ['11. Faculté de résoudre.', 'Vous avez la faculté de résoudre le présent contrat à votre seule discrétion dans un délai de dix (10) jours qui suit celui où chacune des parties est en possession d\'un double de l\'Entente. Pour exercer cette faculté, vous pourrez utiliser le formulaire de résolution joint en annexe au présent contrat.'],
  ['12. Intégralité du contrat.', 'Lorsque vous l\'aurez signé, le présent contrat constitue la totalité de l\'entente d\'achat des biens et services y énumérés. Après que vous et Home Depot aurez signé le contrat, aucune modification aux conditions ou à celles du bon de commande n\'aura d\'effet ni ne liera les parties à moins d\'avoir été faite suivant les dispositions de l\'article 5 du présent contrat.'],
];

export function buildQuebecContractHTML(quote, services, materials, signatureData = null, _sourceQuotes = []) {
  const validServices = (services || []).filter((s) => s.line_item_name && !s.is_optional && s.service_type !== 'AFS Service Archive');
  const validMaterials = (materials || []).filter((m) => m.material && m.source !== 'AFS Archive');

  const subtotal = quote.subtotal || 0;
  const total = quote.total || 0;
  const taxAmount = quote.tax_amount || 0;
  const tps = subtotal * 0.05;
  const tvq = taxAmount > 0 ? Math.max(0, taxAmount - tps) : subtotal * 0.09975;

  const payment1 = total * 0.4;
  const payment2 = total * 0.4;
  const payment3 = total * 0.2;

  const customerSig = signatureData?.signatureDataUrl || quote.customer_signature || '';
  const customerSigDate = signatureData?.dateSigned || quote.customer_signature_date || '';
  const repSig = quote.rep_signature || '';
  const repSigDate = quote.rep_signature_date || '';

  const serviceRow = (s) => {
    const d = getDesc(s);
    const name = esc(s.line_item_name);
    const body = d && d !== s.line_item_name ? ' – ' + esc(d).replace(/\n/g, '<br/>') : '';
    return `<tr><td colspan="2">${serviceQtyPrefix(s)}${name}${body}</td></tr>`;
  };

  const materialRow = (m) => {
    const qty = m.quantity || 1;
    const price = (m.unit_price || 0) > 0 ? m.unit_price * qty : (m.material_allowance || 0) * qty;
    const kind = (m.unit_price || 0) > 0 ? '' : ' (allocation)';
    return `<tr><td>${qty} × ${esc(m.sku || '')} <strong>${esc(m.material)}</strong>${kind}</td><td class="r">${money(price)}</td></tr>`;
  };

  // One band per renovation section when the quote holds more than one section;
  // a single-section quote prints exactly as before.
  const descriptionRows = sectionedRows(
    [...validServices, ...validMaterials],
    (row) => (row.line_item_name ? serviceRow(row) : materialRow(row)),
    (label) => `<tr><td colspan="2" style="background:#eee;font-weight:700;padding:4px 6px;">${esc(label)}</td></tr>`,
  );

  const sigBlock = (img, date, label) => `
    <div class="sigcell"><strong>${label}</strong>
      ${img ? `<img src="${img}" style="max-height:44px;max-width:220px;display:block;background:#fff;border-bottom:1px solid #000;" alt="${label}"/>` : '<div class="line"></div>'}
      <div class="small">DATE : ${esc(date)}</div></div>`;

  const header = (page) => `
    <table class="hdr"><tr>
      <td style="width:150px"><div class="brand">THE HOME DEPOT<br/><strong>SERVICES D'INSTALLATION</strong><br/><span class="small">RBQ : 8259-1660-37</span></div></td>
      <td style="text-align:center"><div class="title">PROPOSITION ET ENTENTE D'INSTALLATION</div>
        <div class="small">INSTALLATION PAR UN ENTREPRENEUR AUTORISÉ DE HOME DEPOT CANADA INC.<br/>Numéro de permis de commerçant itinérant : 118262 &nbsp;|&nbsp; Numéro de permis R.B.Q. : 8259-1660-37<br/>Bureau chef de la province de Québec : 2100 Boulevard du Souvenir, Laval, Québec, H7N 6J7</div></td>
      <td style="width:150px" class="small">${page}<br/>N° DE LEAD : ${esc(quote.lead_number || quote.quote_number || '')}<br/>N° MAGASIN HD : ${esc(quote.store_number || '')}</td>
    </tr></table>`;

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>Proposition et entente d'installation</title>
<style>
  @page { size: letter; margin: 0.4in; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; margin: 0; color: #000; }
  .page { width: 100%; max-width: 850px; margin: 0 auto; border: 1px solid #000; padding: 10px 14px; box-sizing: border-box; }
  .page + .page { page-break-before: always; }
  .hdr { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
  .title { font-family: Georgia, serif; font-weight: 800; font-size: 16px; margin-bottom: 4px; }
  .brand { border: 1px solid #000; padding: 6px; font-size: 10px; }
  .small { font-size: 9px; }
  .box { border: 1px solid #000; margin-bottom: 6px; }
  .box h4 { margin: 0; padding: 3px 6px; background: #f0f0f0; font-size: 10px; text-transform: uppercase; border-bottom: 1px solid #000; }
  .box table { width: 100%; border-collapse: collapse; }
  .box td { padding: 3px 6px; border-bottom: 1px solid #ccc; vertical-align: top; }
  .r { text-align: right; white-space: nowrap; }
  .desc { width: 100%; border-collapse: collapse; }
  .desc td { border-bottom: 1px solid #ccc; padding: 3px 6px; font-size: 10px; }
  .totals { width: 55%; margin-left: auto; border-collapse: collapse; margin-top: 6px; }
  .totals td { border: 1px solid #000; padding: 3px 6px; font-size: 11px; }
  .pay { width: 100%; border-collapse: collapse; margin-top: 8px; }
  .pay td { border: 1px solid #000; padding: 5px 6px; width: 33%; }
  .legal { font-size: 9px; line-height: 1.35; margin: 8px 0; text-align: justify; }
  .sigrow { display: flex; justify-content: space-between; gap: 20px; margin-top: 12px; }
  .sigcell { width: 48%; font-size: 10px; }
  .line { border-bottom: 1px solid #000; height: 26px; }
  .terms p { font-size: 8.5px; line-height: 1.32; margin: 4px 0; text-align: justify; }
  .terms strong.t { font-size: 9.5px; }
</style>
</head>
<body>
<div class="page">
  ${header('Page 1 de 2')}
  <div class="box"><h4>Informations du client</h4><table>
    <tr><td><strong>Nom :</strong> ${esc(quote.customer_name)}</td><td><strong>Téléphone résidence :</strong> ${esc(quote.customer_phone)}</td></tr>
    <tr><td><strong>Adresse :</strong> ${esc(quote.customer_address)}</td><td><strong>Courriel :</strong> ${esc(quote.customer_email)}</td></tr>
  </table></div>
  <div class="box"><h4>Adresse de l'installation (si différente de l'adresse du client)</h4><table>
    <tr><td>${esc(quote.customer_address)}</td></tr>
    <tr><td class="small">Date d'installation (le ou vers le) : ${esc(quote.site_visit_date || '')} &nbsp;&nbsp; Date de fin des travaux (le ou vers le) : ${esc(quote.projected_duration || '')}<br/>(Dates sujettes à changement en raison d'une non disponibilité du Client ou d'autres événements imprévus)</td></tr>
  </table></div>
  <div class="box"><h4>Information du représentant</h4><table>
    <tr><td><strong>Nom :</strong> ${esc(quote.sales_rep_name)}</td><td><strong>Téléphone :</strong> 1-888-510-7366${quote.sales_rep_phone ? ' / ' + esc(quote.sales_rep_phone) : ''}</td></tr>
    <tr><td colspan="2"><strong>Courriel :</strong> ${esc(quote.sales_rep_email)}</td></tr>
  </table></div>
  <div class="box"><h4>Information de l'installateur</h4><table>
    <tr><td><strong>Nom :</strong> Tri Coast Renovations</td><td><strong>Téléphone :</strong> 1-888-510-7366</td></tr>
    <tr><td><strong>Adresse :</strong> 4 Abacus Rd, Brampton, ON L6T 5J6</td><td><strong>Numéro de permis R.B.Q. :</strong> </td></tr>
  </table></div>
  <div class="box"><h4>Description des produits et services à fournir et installer</h4>
    <table class="desc">${descriptionRows || '<tr><td>&nbsp;</td></tr>'}</table>
    ${quote.notes ? `<div class="small" style="padding:4px 6px;"><strong>Notes :</strong><br/>${esc(quote.notes).replace(/\n/g, '<br/>')}</div>` : ''}
  </div>
  <table class="totals">
    <tr><td colspan="2">${renovationTotalsHtml({ services: validServices, materials: validMaterials, quote: { ...quote, subtotal }, fontSize: 10, money })}</td></tr>
    <tr><td>TOTAL POUR LES PRODUITS ET SERVICES</td><td class="r">${money(subtotal)}</td></tr>
    <tr><td>SOUS-TOTAL</td><td class="r">${money(subtotal)}</td></tr>
    <tr><td>T.P.S. (5 %)</td><td class="r">${money(tps)}</td></tr>
    <tr><td>T.V.Q. (9,975 %)</td><td class="r">${money(tvq)}</td></tr>
    <tr><td><strong>PRIX TOTAL</strong></td><td class="r"><strong>${money(total)}</strong></td></tr>
  </table>
  <table class="pay"><tr>
    <td><div class="small">Paiement du dépôt</div><strong>${money(payment1)}</strong></td>
    <td><div class="small">Paiement durant l'installation</div><strong>${money(payment2)}</strong></td>
    <td><div class="small">Paiement à la fin des travaux</div><strong>${money(payment3)}</strong></td>
  </tr></table>
  <div class="legal">Le paiement complet du Prix Total est exigible à la fin des travaux. Pour certaines installations sur commandes spéciales, le Client doit payer un dépôt au montant stipulé ci-haut. Ce dépôt est exigible 10 jours suivant celui où le Client est en possession d\u2019un exemplaire de ce contrat. À moins qu\u2019il en soit prévu autrement au présent contrat, ce dépôt sera retourné au Client suivant les termes de l\u2019article 2129 du Code civil du Québec, le cas échéant, si le Client décide de résilier ce contrat avant la fin des travaux.</div>
  <div class="legal"><strong>Ceci n\u2019est qu\u2019une proposition et les prix seront valides pour une période de 30 jours de la date de la proposition. En signant le présent document, vous acceptez que ce document devienne le contrat entre les parties.</strong></div>
  <div class="legal">En signant ce contrat, vous autorisez Home Depot à facturer le Prix Total (tel qu\u2019indiqué ci-haut) à la méthode de paiement et/ou au numéro de compte ci-désigné.</div>
  <div class="small"><strong>VOIR VERSO</strong></div>
</div>
<div class="page terms">
  ${header('Page 2 de 2')}
  <div style="text-align:center;font-weight:800;margin-bottom:4px;">TERMES ET CONDITIONS</div>
  ${TERMS.map(([t, body]) => `<p><strong class="t">${t}</strong> ${body}</p>`).join('')}
  <p><strong>Signature du Client :</strong> Vous reconnaissez avoir pris connaissance et compris les termes et conditions ainsi que les spécifications, plans et devis (le cas échéant) de ce contrat, et que le représentant de Home Depot a d\u2019abord signé ce contrat et vous l\u2019a remis pour vous permettre de le signer et qu\u2019il vous a remis un double.</p>
  <div class="sigrow">
    ${sigBlock(customerSig, customerSigDate, 'SIGNATURE DU CLIENT')}
    ${sigBlock(repSig, repSigDate, 'SIGNATURE DU REPRÉSENTANT DE HOME DEPOT OU DE L\'INSTALLATEUR AUTORISÉ')}
  </div>
  <div class="small" style="margin-top:6px;">ADRESSE : ${esc(quote.customer_address)}</div>
</div>
</body>
</html>`;
}