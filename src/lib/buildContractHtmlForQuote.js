import { buildContractHTML, buildAddOnContractHTML, buildPrivateContractHTML, buildAlbertaContractHTML, buildBCContractHTML, isBC } from '@/lib/contractUtils';
import { buildTileInstallContractHTML, isTileInstall } from '@/lib/tileInstallContract';

import { isQuebec, buildQuebecContractHTML } from '@/lib/quebecContract';

const isAlbertaRegion = (region) => region === 'Calgary' || region === 'Edmonton';

/**
 * Builds the contract HTML for a quote using the same region / add-on / private
 * routing logic as the ContractPDF button. Returns { html, label }.
 */
export function buildContractHtmlForQuote(quote, services, materials, sourceQuotes = []) {
  const isAddOn = !!quote.parent_quote_id;
  // Tile-install jobs use a dedicated Cera Stone contract with a single full
  // payment due upon signing — checked first so it applies even to merged or
  // private quotes that happen to be tile installs.
  const html = isTileInstall(quote)
    ? buildTileInstallContractHTML(quote, services, materials, null, sourceQuotes)
    : quote.is_private
      ? buildPrivateContractHTML(quote, services, materials, null, sourceQuotes)
      : isAddOn
        ? buildAddOnContractHTML(quote, services, materials, null)
        : isQuebec(quote.region)
          ? buildQuebecContractHTML(quote, services, materials, null, sourceQuotes)
        : isBC(quote.region)
          ? buildBCContractHTML(quote, services, materials, null, sourceQuotes)
          : isAlbertaRegion(quote.region)
            ? buildAlbertaContractHTML(quote, services, materials, null, sourceQuotes)
            : buildContractHTML(quote, services, materials, null, sourceQuotes);
  const label = isAddOn ? `Change Order – ${quote.quote_number}` : `Contract – ${quote.quote_number}`;
  return { html, label };
}