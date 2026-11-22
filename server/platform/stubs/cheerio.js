// Stub for npm:cheerio. Not a parser: selections are always empty, which is what a
// scraper sees on a page it cannot read. Tests that need parsing should mock the
// calling function's fetch to return no HTML instead.
function emptySelection() {
  const sel = {
    length: 0,
    first: () => sel, last: () => sel, eq: () => sel, find: () => sel, children: () => sel, parent: () => sel,
    next: () => sel, prev: () => sel, filter: () => sel, closest: () => sel,
    text: () => '', html: () => '', attr: () => undefined, val: () => undefined, data: () => undefined,
    each: () => sel, map: () => ({ get: () => [], toArray: () => [] }), toArray: () => [], get: () => [],
  };
  return sel;
}
export function load() {
  const $ = () => emptySelection();
  $.root = () => emptySelection();
  $.html = () => '';
  $.text = () => '';
  return $;
}
export default { load };
