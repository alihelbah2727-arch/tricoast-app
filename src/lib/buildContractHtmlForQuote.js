import { buildContractHTML, buildAddOnContractHTML, buildPrivateContractHTML, buildAlbertaContractHTML, buildBCContractHTML, isBC } from '@/lib/contractUtils';

const isAlbertaRegion = (region) => region === 'Calgary' || region === 'Edmonton';

/**
 * Builds the contract HTML for a quote using the same region / add-on / private
 * routing logic as the ContractPDF button. Returns { html, label }.
 */
export function buildContractHtmlForQuote(quote, services, materials, sourceQuotes = []) {
  const isAddOn = !!quote.parent_quote_id;
  const html = quote.is_private
    ? buildPrivateContractHTML(quote, services, materials, null, sourceQuotes)
    : isAddOn
      ? buildAddOnContractHTML(quote, services, materials, null)
      : isBC(quote.region)
        ? buildBCContractHTML(quote, services, materials, null, sourceQuotes)
        : isAlbertaRegion(quote.region)
          ? buildAlbertaContractHTML(quote, services, materials, null, sourceQuotes)
          : buildContractHTML(quote, services, materials, null, sourceQuotes);
  const label = isAddOn ? `Change Order – ${quote.quote_number}` : `Contract – ${quote.quote_number}`;
  return { html, label };
}