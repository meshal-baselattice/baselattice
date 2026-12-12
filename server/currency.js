/* Two currencies: the workspace currency is what the business sells in (invoices, receipts,
   consignment, reports). An optional purchase currency is what its suppliers bill in (supplier
   bills and purchase orders), for example a Qatar wholesaler buying from the UAE in AED.
   Each record keeps the currency it was saved in; amounts are never silently converted. The one
   conversion is on receiving stock: the unit cost is turned into the selling currency at the rate
   saved on that bill, so product cost and margins are in the currency sales are made in. */

export const PURCHASE_TYPES = ['bill', 'purchase_order'];

/* Units of each currency per US dollar, for currencies held at a fixed peg. Used only to
   suggest a rate; the owner can change it on each receipt. */
const USD_PEGS = { USD: 1, AED: 3.6725, SAR: 3.75, QAR: 3.64, BHD: 0.376, OMR: 0.3845 };

/* What 1 unit of `from` is worth in `to`, when both are pegged to the dollar; otherwise null. */
export function pegRate(from, to) {
  if (from === to) return 1;
  if (!USD_PEGS[from] || !USD_PEGS[to]) return null;
  return Math.round((USD_PEGS[to] / USD_PEGS[from]) * 1e6) / 1e6;
}

export const salesCurrency = profile => profile?.currency || 'AED';
export const purchaseCurrency = profile => profile?.purchaseCurrency || salesCurrency(profile);
export const isTwoCurrency = profile => purchaseCurrency(profile) !== salesCurrency(profile);
/* The currency a new record of this type is saved in. */
export const currencyFor = (type, profile) => PURCHASE_TYPES.includes(type) ? purchaseCurrency(profile) : salesCurrency(profile);
/* The rate suggested on a receipt: the owner's saved rate, else the peg, else none. */
export const defaultRate = profile => {
  if (!isTwoCurrency(profile)) return 1;
  const saved = Number(profile?.fxRate);
  return Number.isFinite(saved) && saved > 0 ? saved : pegRate(purchaseCurrency(profile), salesCurrency(profile));
};
