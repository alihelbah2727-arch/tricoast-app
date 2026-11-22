/**
 * Applies a picked Home Depot product to a purchasing material row.
 * Copies the product name, SKU and price (the stock state is shown on the
 * picker itself) while keeping every other field on the row untouched.
 */
export function withHdProduct(row, product) {
  const next = { ...row, material: product.name || row.material };
  if (product.sku) next.sku = product.sku;
  if (typeof product.unit_price === 'number' && product.unit_price > 0) next.unit_price = product.unit_price;
  return next;
}