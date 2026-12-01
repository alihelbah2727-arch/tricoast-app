import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { formatCurrency, CONSTRUCTION_ORDER } from '@/lib/quoteUtils';
import { format } from 'date-fns';
import { Loader2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { buildMergedGroups } from '@/lib/mergedQuoteGroups';
import { sectionGroups } from '@/lib/quoteSectionsDisplay';
import { renovationTotals } from '@/lib/quoteSectionTotals';
import AfsPublicChangeTables from '@/components/quote/AfsPublicChangeTables';
import { fr as frLocale } from 'date-fns/locale';
import { isFrenchQuote } from '@/lib/catalogFrench';
import { labelFr } from '@/lib/i18n/labelTable';

const getDesc = (s) => s.description || s.labour_description || s.plumbing_description || s.electrical_description || s.hvac_description || s.line_item_name || '';

// Section order always follows the English catalog trade name — a French copy of a
// line item carries the original in `service_type_en` / `category_en`.
const tradeSortIndex = (s) => {
  const idx = CONSTRUCTION_ORDER.indexOf(s?.service_type_en || s?.service_type || s?.category_en || s?.category);
  return idx === -1 ? 999 : idx;
};

const formatDescription = (desc) => {
  if (!desc) return null;
  const lines = desc.split('\n').filter(l => l.trim() !== '');
  const hasBullets = lines.some(line => line.trim().startsWith('-') || line.trim().startsWith('•'));
  if (hasBullets) {
    return (
      <div style={{ fontSize: '12px', color: '#555', lineHeight: '1.6' }}>
        {lines.map((line, idx) => {
          const isBullet = line.trim().startsWith('-') || line.trim().startsWith('•');
          if (isBullet) {
            return (
              <div key={idx} style={{ display: 'flex', gap: '6px' }}>
                <span style={{ color: '#F26522', fontWeight: 'bold' }}>•</span>
                <span>{line.replace(/^[-•]\s*/, '').trim()}</span>
              </div>
            );
          }
          return <div key={idx}>{line}</div>;
        })}
      </div>
    );
  }
  return <div style={{ fontSize: '12px', color: '#555', lineHeight: '1.6', whiteSpace: 'pre-wrap' }}>{desc}</div>;
};

export default function PublicQuoteView() {
  // Versioned links (…/public-quote/<quoteId>/<token>) resolve to the frozen
  // sent version, so unsent Quote Builder edits can never appear here.
  const { id, token } = useParams();
  const [quote, setQuote] = useState(null);
  const [services, setServices] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [sourceQuotes, setSourceQuotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [dependencyParentMap, setDependencyParentMap] = useState({});

  const callFn = async (name, body) => {
    const res = await base44.functions.invoke(name, body);
    return res.data;
  };

  useEffect(() => {
    if (!id) return;
    const session_id = `pub_${id}_${Date.now()}`;
    const view_start = new Date().toISOString();
    callFn('recordQuoteView', { quote_id: id, action: 'start', view_type: 'quote', session_id, view_start }).catch(() => {});

    // Heartbeat every 30s so we capture duration even if beforeunload doesn't fire
    const heartbeat = setInterval(() => {
      callFn('recordQuoteView', { quote_id: id, action: 'heartbeat', session_id, view_end: new Date().toISOString() }).catch(() => {});
    }, 30000);

    const sendEnd = () => {
      clearInterval(heartbeat);
      callFn('recordQuoteView', { quote_id: id, action: 'end', session_id, view_end: new Date().toISOString() }).catch(() => {});
    };

    window.addEventListener('beforeunload', sendEnd);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') sendEnd();
    });

    return () => {
      clearInterval(heartbeat);
      window.removeEventListener('beforeunload', sendEnd);
    };
  }, [id]);

  useEffect(() => {
    const load = async () => {
      try {
        const data = await callFn('getPublicQuoteData', { quote_id: id, token });
        if (data.error) {
          setError('Quote not found. Please check your link or contact your consultant.');
        } else {
          setQuote(data.quote || null);
          // A Quebec / French quote arrives with the French copy of its line items.
          setServices(data.services_fr || data.services || []);
          setMaterials(data.materials || []);
          setSourceQuotes(data.sourceQuotes || []);
          if (!data.quote) setError('Quote not found. Please check your link or contact your consultant.');
        }
      } catch (err) {
        setError('Unable to load quote. Please check your link or contact your consultant.');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [id, token]);

  // Fetch active ServiceDependency rules so a dependent (child) line item can be
  // hidden from the public scope of work only when its required parent is NOT on
  // the quote — mirrors the QuotePreview filter.
  useEffect(() => {
    base44.entities.ServiceDependency.list(null, 5000).then(rows => {
      const map = {};
      (rows || []).forEach(d => {
        if (d.is_active === false || !d.service_number) return;
        const child = String(d.service_number);
        if (!map[child]) map[child] = [];
        if (d.depends_on_service_number) map[child].push(String(d.depends_on_service_number));
      });
      setDependencyParentMap(map);
    }).catch(() => {});
  }, []);

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center">
      <Loader2 className="w-8 h-8 animate-spin text-gray-400" />
    </div>
  );

  if (error || !quote) return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100">
      <div className="bg-white rounded-xl shadow p-8 max-w-md text-center">
        <div style={{ fontSize: '40px', marginBottom: '16px' }}>📋</div>
        <h2 style={{ fontSize: '18px', fontWeight: '700', color: '#1B2A4A', marginBottom: '8px' }}>Quote Not Found</h2>
        <p style={{ fontSize: '14px', color: '#666', lineHeight: '1.6' }}>
          {error || 'This quote link may be invalid or expired. Please contact your consultant for a new link.'}
        </p>
        <div style={{ marginTop: '20px', fontSize: '12px', color: '#F26522', fontWeight: '600' }}>
          Tri Coast Renovations · 1-888-510-RENO (7366)
        </div>
      </div>
    </div>
  );

  // Set of service_numbers present on this quote, used to decide whether a
  // dependent child's required parent has been added.
  const quoteServiceNumbers = new Set(services.map(s => s.service_number).filter(Boolean).map(String));
  // Hide a dependent (child) line item only when none of its required parents are
  // on the quote — when the parent IS present, the child is a real, charged item.
  const isDependentHidden = (s) => {
    const sNum = String(s.service_number || '');
    if (!sNum) return false;
    const parents = dependencyParentMap[sNum];
    if (!parents || parents.length === 0) return false;
    return !parents.some(p => quoteServiceNumbers.has(p));
  };
  const validServices = services.filter(s => s.line_item_name && !s.is_optional && !isDependentHidden(s));
  const validMaterials = materials.filter(m => m.material);
  // A version sent with material allowances / unit prices hidden shows the
  // materials by name only — the flag is frozen into that sent version.
  const hideMaterialPricing = quote?.hide_material_pricing === true;
  const isMerged = (quote.merged_from_quote_ids || []).length > 0;
  // An AFS add-on shows its material and service change lines the same way the
  // AFS contract does (removed in red, added in green), so it gets the change
  // tables instead of the generic scope / material-allowance sections.
  const isAfsQuote = quote.renovation_type === 'AFS Add-on';

  const freshSubtotal = quote.subtotal || 0;
  // One price per renovation when the quote covers more than one, so the
  // customer sees what each renovation costs next to the combined total.
  const renoTotals = isAfsQuote ? [] : renovationTotals({ services: validServices, materials: validMaterials, sourceQuotes, quote });
  const freshTotal = quote.total || 0;
  const freshMonthly = quote.monthly_loan_estimate || 0;
  // A Quebec / French customer reads this document in French: the reviewed label
  // table for the document's own wording, and the French catalog line items the
  // backend already returned for this quote.
  const fr = isFrenchQuote(quote);
  const t = (s) => (fr && s ? labelFr(s) : s);
  const taxLabel = ['British Columbia'].includes(quote.region)
    ? t('PST+GST')
    : ['Calgary', 'Edmonton', 'Alberta'].includes(quote.region)
      ? t('GST')
      : fr ? 'TPS+TVQ' : 'HST';
  const quoteDate = quote.quote_date
    ? format(new Date(quote.quote_date), fr ? 'd MMMM yyyy' : 'MMMM d, yyyy', fr ? { locale: frLocale } : undefined)
    : '';

  return (
    <div className="min-h-screen bg-gray-100 py-8 px-4">
      <div className="max-w-3xl mx-auto bg-white rounded-xl shadow-lg overflow-hidden">
        {/* Header */}
        <div style={{ borderBottom: '3px solid #F26522', padding: '24px 32px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <img
              src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png"
              alt="Tri Coast Renovations"
              style={{ height: '50px' }}
            />
            <div style={{ color: '#D32F2F', fontSize: '10px', fontWeight: '700', marginTop: '4px', letterSpacing: '0.3px', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <img src="https://flagcdn.com/w80/ca.png" alt="Canada Flag" style={{ width: '16px', height: '11px', display: 'block' }} />
              {t('A Proud Canadian Company')}
              <img src="https://flagcdn.com/w80/ca.png" alt="Canada Flag" style={{ width: '16px', height: '11px', display: 'block' }} />
            </div>
            <div style={{ fontSize: '11px', color: '#F26522', fontWeight: '700', marginTop: '4px' }}>{t("The Home Depot's Trusted National Renovator")}</div>
            <div style={{ fontSize: '11px', color: '#555' }}>1-888-510-RENO (7366)</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '18px', fontWeight: '800', color: '#1B2A4A' }}>{t('QUOTATION')}</div>
            <div style={{ fontSize: '13px', color: '#555' }}>{quote.quote_number}</div>
            <div style={{ fontSize: '12px', color: '#888' }}>{quoteDate}</div>
          </div>
        </div>

        <div style={{ padding: '24px 32px' }}>
          {/* Customer & Consultant */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '24px' }}>
            <div style={{ background: '#f8f9fa', borderRadius: '8px', padding: '14px' }}>
              <div style={{ fontSize: '10px', textTransform: 'uppercase', color: '#999', fontWeight: '700', marginBottom: '6px' }}>{t('Customer')}</div>
              <div style={{ fontWeight: '700', fontSize: '13px' }}>{quote.customer_name}</div>
              {quote.customer_address && <div style={{ fontSize: '12px', color: '#555', marginTop: '2px' }}>{quote.customer_address}</div>}
              {quote.customer_email && <div style={{ fontSize: '12px', color: '#555' }}>{quote.customer_email}</div>}
              {quote.customer_phone && <div style={{ fontSize: '12px', color: '#555' }}>{quote.customer_phone}</div>}
            </div>
            <div style={{ background: '#f8f9fa', borderRadius: '8px', padding: '14px' }}>
              <div style={{ fontSize: '10px', textTransform: 'uppercase', color: '#999', fontWeight: '700', marginBottom: '6px' }}>{t('Consultant')}</div>
              <div style={{ fontWeight: '700', fontSize: '13px' }}>{quote.sales_rep_name}</div>
              {quote.sales_rep_email && <div style={{ fontSize: '12px', color: '#555', marginTop: '2px' }}>{quote.sales_rep_email}</div>}
              {quote.sales_rep_phone && <div style={{ fontSize: '12px', color: '#555' }}>{quote.sales_rep_phone}</div>}
              {quote.store_name && <div style={{ fontSize: '12px', color: '#555' }}>{t('Store')}: {quote.store_name}</div>}
            </div>
          </div>

          {/* Scope Title */}
          <div style={{ textAlign: 'center', fontWeight: '700', fontSize: '13px', margin: '16px 0', padding: '8px 0', borderTop: '1px solid #d9d9d9', borderBottom: '1px solid #d9d9d9', color: '#1B2A4A' }}>
            {t('SCOPE OF WORK')} – {t(quote.renovation_type || '')} – {quoteDate}
          </div>

          {/* Scope of Work */}
          {isAfsQuote && (
            <AfsPublicChangeTables services={validServices} pricingVisible={quote.afs_pricing_visible !== false} />
          )}

          {!isAfsQuote && validServices.length > 0 && (
            <div style={{ marginBottom: '24px' }}>
              {isMerged ? (
                (() => {
                  const sortedServices = [...validServices].sort((a, b) => tradeSortIndex(a) - tradeSortIndex(b));
                  return buildMergedGroups(sortedServices, sourceQuotes, quote).map(({ key: groupKey, label: renoType, items: renoServices }) => {
                    const renoGrouped = {};
                    renoServices.forEach(s => {
                      const key = s.service_type || s.category;
                      if (!renoGrouped[key]) renoGrouped[key] = [];
                      renoGrouped[key].push(s);
                    });
                    return (
                      <div key={groupKey} style={{ marginBottom: '20px' }}>
                        <div style={{ background: '#F26522', color: 'white', padding: '6px 14px', borderRadius: '6px', fontSize: '13px', fontWeight: '800', marginBottom: '10px' }}>
                          {t(renoType)}
                        </div>
                        {Object.keys(renoGrouped).sort((a, b) => tradeSortIndex(renoGrouped[a][0]) - tradeSortIndex(renoGrouped[b][0])).map(scope => (
                          <div key={scope} style={{ marginBottom: '12px' }}>
                            <div style={{ background: '#1B2A4A', color: 'white', padding: '6px 12px', borderRadius: '4px 4px 0 0', fontSize: '12px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.3px' }}>
                              {t(scope)}
                            </div>
                            <div style={{ border: '1px solid #e5e7eb', borderTop: 'none', borderRadius: '0 0 4px 4px', overflow: 'hidden' }}>
                              {renoGrouped[scope].map((s, i) => (
                                <div key={i} style={{ padding: '8px 12px', borderBottom: i < renoGrouped[scope].length - 1 ? '1px solid #f0f0f0' : 'none', background: i % 2 === 0 ? 'white' : '#f8f9fa' }}>
                                  {formatDescription(getDesc(s))}
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  });
                })()
              ) : (
                // Single quote: group by trade, with one band per renovation
                // section when the quote holds more than one renovation.
                (() => {
                  const tradeBlocks = (items) => {
                    const byTrade = {};
                    items.forEach(s => {
                      const key = s.service_type || s.category;
                      if (!byTrade[key]) byTrade[key] = [];
                      byTrade[key].push(s);
                    });
                    return Object.keys(byTrade).sort((a, b) => tradeSortIndex(byTrade[a][0]) - tradeSortIndex(byTrade[b][0])).map(scope => (
                      <div key={scope} style={{ marginBottom: '16px' }}>
                        <div style={{ background: '#1B2A4A', color: 'white', padding: '6px 12px', borderRadius: '4px 4px 0 0', fontSize: '12px', fontWeight: '700', textTransform: 'uppercase' }}>
                          {scope}
                        </div>
                        <div style={{ border: '1px solid #e5e7eb', borderTop: 'none', borderRadius: '0 0 4px 4px', overflow: 'hidden' }}>
                          {byTrade[scope].map((s, i) => (
                            <div key={i} style={{ padding: '8px 12px', borderBottom: i < byTrade[scope].length - 1 ? '1px solid #f0f0f0' : 'none', background: i % 2 === 0 ? 'white' : '#f8f9fa' }}>
                              {formatDescription(getDesc(s))}
                            </div>
                          ))}
                        </div>
                      </div>
                    ));
                  };
                  const secGroups = sectionGroups(validServices);
                  if (!secGroups.length) return tradeBlocks(validServices);
                  return secGroups.map(g => (
                    <div key={g.key} style={{ marginBottom: '8px' }}>
                      <div style={{ background: '#F26522', color: 'white', padding: '6px 14px', borderRadius: '6px', fontSize: '13px', fontWeight: '800', marginBottom: '10px' }}>
                        {t(g.label)}
                      </div>
                      {tradeBlocks(g.items)}
                    </div>
                  ));
                })()
              )}
            </div>
          )}

          {/* Material Allowances */}
          {!isAfsQuote && validMaterials.length > 0 && (
            <div style={{ marginBottom: '24px' }}>
              {isMerged ? (
                (() => {
                  return buildMergedGroups(validMaterials, sourceQuotes, quote).map(({ key: groupKey, label: renoType, items: renoMats }) => (
                    <div key={groupKey} style={{ marginBottom: '16px' }}>
                      <div style={{ background: '#F26522', color: 'white', padding: '5px 12px', borderRadius: '4px 4px 0 0', fontSize: '12px', fontWeight: '800' }}>{t(renoType)}</div>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                        <thead>
                          <tr>
                            {(hideMaterialPricing ? ['Material', 'Description', 'Qty'] : ['Material', 'Description', 'Qty', 'Price / Allowance', 'Total']).map(h => (
                              <th key={h} style={{ background: '#1B2A4A', color: 'white', padding: '7px 10px', textAlign: h === 'Qty' || h === 'Price / Allowance' || h === 'Total' ? 'right' : 'left' }}>{t(h)}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {renoMats.map((m, i) => {
                            const unitPrice = (m.unit_price || 0) > 0 ? m.unit_price : (m.material_allowance || 0);
                            const total = unitPrice * (m.quantity || 1);
                            return (
                              <tr key={i} style={{ background: i % 2 === 0 ? 'white' : '#f8f9fa' }}>
                                <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee' }}>{m.material}</td>
                                <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee', color: '#666' }}>{m.description}</td>
                                <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee', textAlign: 'right' }}>{m.quantity}</td>
                                {!hideMaterialPricing && (
                                  <>
                                    <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee', textAlign: 'right' }}>{unitPrice > 0 ? formatCurrency(unitPrice) : '—'}</td>
                                    <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee', textAlign: 'right', fontWeight: '600' }}>{formatCurrency(total)}</td>
                                  </>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ));
                })()
              ) : (
                <>
                  <div style={{ fontWeight: '700', fontSize: '13px', color: '#1B2A4A', marginBottom: '8px' }}>{t('Material Allowances')}</div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                    <thead>
                      <tr>
                        {(hideMaterialPricing ? ['Material', 'Description', 'Qty'] : ['Material', 'Description', 'Qty', 'Price / Allowance', 'Total']).map(h => (
                          <th key={h} style={{ background: '#1B2A4A', color: 'white', padding: '7px 10px', textAlign: h === 'Qty' || h === 'Price / Allowance' || h === 'Total' ? 'right' : 'left' }}>{t(h)}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(() => {
                        const materialRow = (m, i) => {
                          const unitPrice = (m.unit_price || 0) > 0 ? m.unit_price : (m.material_allowance || 0);
                          const total = unitPrice * (m.quantity || 1);
                          return (
                            <tr key={i} style={{ background: i % 2 === 0 ? 'white' : '#f8f9fa' }}>
                              <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee' }}>{m.material}</td>
                              <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee', color: '#666' }}>{m.description}</td>
                              <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee', textAlign: 'right' }}>{m.quantity}</td>
                              {!hideMaterialPricing && (
                                <>
                                  <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee', textAlign: 'right' }}>{unitPrice > 0 ? formatCurrency(unitPrice) : '—'}</td>
                                  <td style={{ padding: '7px 10px', borderBottom: '1px solid #eee', textAlign: 'right', fontWeight: '600' }}>{formatCurrency(total)}</td>
                                </>
                              )}
                            </tr>
                          );
                        };
                        // One header row per renovation section when the quote
                        // holds more than one; a single-section quote stays flat.
                        const matSections = sectionGroups(validMaterials);
                        if (!matSections.length) return validMaterials.map(materialRow);
                        return matSections.flatMap(g => [
                          <tr key={`sec-${g.key}`}>
                            <td colSpan={hideMaterialPricing ? 3 : 5} style={{ background: '#e8eaed', borderLeft: '3px solid #F26522', padding: '6px 10px', fontSize: '11px', fontWeight: '800' }}>{t(g.label)}</td>
                          </tr>,
                          ...g.items.map(materialRow),
                        ]);
                      })()}
                    </tbody>
                  </table>
                </>
              )}
            </div>
          )}

          {/* Totals */}
          <div style={{ maxWidth: '300px', marginLeft: 'auto', marginTop: '16px' }}>
            {renoTotals.length > 0 && (
              <div style={{ border: '1px solid #e5e7eb', borderRadius: '8px', overflow: 'hidden' }}>
                {renoTotals.map((r, i) => (
                  <div key={r.key} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', padding: '9px 14px', fontSize: '12px', background: i % 2 === 0 ? 'white' : '#f8f9fa', borderTop: i === 0 ? 'none' : '1px solid #f0f0f0' }}>
                    <span style={{ color: '#1B2A4A', fontWeight: '600' }}>{t(r.label)}</span>
                    <span style={{ color: '#1B2A4A', fontWeight: '700', whiteSpace: 'nowrap' }}>{formatCurrency(r.total)}</span>
                  </div>
                ))}
              </div>
            )}
            <div style={{ background: '#F26522', color: 'white', padding: '12px 16px', borderRadius: '8px', marginTop: '8px', display: 'flex', justifyContent: 'space-between', fontSize: '16px', fontWeight: '700' }}>
              <span>{t(renoTotals.length > 0 ? 'MERGED TOTAL' : 'TOTAL')}</span>
              <span>{formatCurrency(freshSubtotal)} <span style={{ fontSize: '13px', fontWeight: '400', opacity: 0.9 }}>(+ {taxLabel})</span></span>
            </div>
          </div>

          {freshMonthly > 0 && (
            <div style={{ marginTop: '12px', padding: '10px 14px', background: '#f0f7ff', border: '1px solid #b3d4f5', borderRadius: '6px', fontSize: '12px', color: '#1B2A4A', textAlign: 'center' }}>
              💳 {t('Home Depot Project Loan')}: <strong>{fr
                ? `${freshMonthly.toFixed(2).replace('.', ',')} $/mois pendant 60 mois à 8,99 % (taux annuel)`
                : `$${freshMonthly.toFixed(2)}/mo for 60 months at 8.99% APR`}</strong> — <a href="https://www.financeit.ca/s/2XdDYg" target="_blank" rel="noopener noreferrer" style={{ color: '#F26522' }}>{t('Apply here')}</a>
            </div>
          )}

          {/* Notes — an AFS add-on already lists every change in the change
              tables above, so its notes block is left out of the quote link. */}
          {!isAfsQuote && quote.notes && (
            <div style={{ background: '#fffbf0', border: '1px solid #ffd89b', borderRadius: '8px', padding: '14px', marginTop: '20px' }}>
              <div style={{ fontSize: '12px', fontWeight: '600', marginBottom: '6px', color: '#1B2A4A' }}>{t('Notes')}</div>
              <div style={{ fontSize: '12px', color: '#555', whiteSpace: 'pre-wrap' }}>{quote.notes}</div>
            </div>
          )}

          {/* Compare Competing Quote — hidden for now */}
          {/* <div style={{ marginTop: '28px', paddingTop: '20px', borderTop: '2px solid #eee' }}>
            <button
              onClick={() => setShowCompare(v => !v)}
              style={{ display: 'flex', alignItems: 'center', gap: '8px', background: showCompare ? '#1B2A4A' : 'white', color: showCompare ? 'white' : '#1B2A4A', border: '2px solid #1B2A4A', borderRadius: '8px', padding: '10px 18px', fontSize: '13px', fontWeight: '700', cursor: 'pointer', transition: 'all 0.2s' }}
            >
              <GitCompare size={16} />
              {showCompare ? 'Hide Comparison Tool' : 'Got Another Quote? Compare It Here'}
            </button>
            {showCompare && (
              <div style={{ marginTop: '16px' }}>
                <QuoteComparisonTool
                  renovationType={quote.renovation_type}
                  ourQuote={{ total: quote.total, subtotal: quote.subtotal, material_total: quote.material_total }}
                  quoteId={id}
                  quoteNumber={quote.quote_number}
                  customerName={quote.customer_name}
                />
              </div>
            )}
          </div> */}

          {/* Footer */}
          <div style={{ marginTop: '32px', paddingTop: '16px', borderTop: '2px solid #eee', textAlign: 'center', fontSize: '11px', color: '#999' }}>
            Prices valid for 30 days from the quote date · Tri Coast Renovations · Home Depot Authorized Contractor
          </div>
        </div>
      </div>
    </div>
  );
}