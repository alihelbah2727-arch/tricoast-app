// Maps a quote to a granular operating territory (GTA, Kelowna, Vancouver, etc.)
// by scanning the customer address + store name for known Canadian cities,
// falling back to the quote's province-level region, then 'unassigned'.
// Used by the Purchasing Hub job tree territory grouping.

// Greater Toronto Area — Toronto + Peel + York + Durham + Halton regions.
const GTA_CITIES = [
  'Toronto', 'Etobicoke', 'North York', 'Scarborough', 'East York', 'Downsview', 'Yorkdale', 'Rexdale', 'Thistletown', 'Weston',
  'Mississauga', 'Streetsville', 'Meadowvale', 'Port Credit', 'Malton', 'Cooksville', 'Clarkson', 'Lorne Park', 'Erin Mills', 'Britannia', 'Lakeview', 'Mineola', 'Lisgar',
  'Brampton', 'Bramalea', 'Mount Pleasant', 'Heart Lake', 'Springdale', 'Castlemore',
  'Caledon', 'Bolton', 'Inglewood', 'Alton',
  'Vaughan', 'Concord', 'Woodbridge', 'Maple', 'Kleinburg', 'Vellore', 'Sonoma',
  'Markham', 'Unionville', 'Milliken', 'Cornell', 'Box Grove', 'Thornhill', 'Langstaff',
  'Richmond Hill', 'Oak Ridges', 'Jefferson', 'Bayview Hill', 'Mill Pond', 'Langstaff',
  'Aurora', 'Newmarket', 'King City', 'Nobleton', 'Schomberg', 'Pottageville',
  'Whitchurch-Stouffville', 'Stouffville', 'Ballantrae', 'Gormley', 'Musselman Lake',
  'East Gwillimbury', 'Holland Landing', 'Mount Albert', 'Queensville', 'Sharon', 'Brown Hill',
  'Bradford', 'Bradford West Gwillimbury', 'Bond Head',
  'Innisfil', 'Alcona', 'Lefroy', 'Gilford', 'Cookstown',
  'Pickering', 'Ajax', 'Whitby', 'Oshawa', 'Brooklin', 'Bowmanville', 'Courtice', 'Clarington', 'Newcastle',
  'Oakville', 'Burlington', 'Milton', 'Halton Hills', 'Georgetown', 'Acton', 'Campbellville', 'Carlisle', 'Waterdown', 'Hornby', 'Limehouse', 'Norval', 'Moffat',
];

const HAMILTON_CITIES = ['Hamilton', 'Stoney Creek', 'Ancaster', 'Dundas', 'Flamborough', 'Glanbrook', 'Binbrook', 'Mount Hope', 'Winona'];
const NIAGARA_CITIES = ['St. Catharines', 'Saint Catharines', 'Niagara Falls', 'Welland', 'Thorold', 'Niagara-on-the-Lake', 'Fort Erie', 'Fonthill', 'Port Colborne', 'Niagara'];
const OTTAWA_CITIES = ['Ottawa', 'Kanata', 'Nepean', 'Orleans', 'Gloucester', 'Vanier', 'Barrhaven', 'Stittsville', 'Manotick', 'Rockcliffe', 'Greely', 'Riverside South', 'Findlay Creek', 'Carp', 'Dunrobin', 'Metcalfe', 'North Gower', 'Cumberland', 'Navan'];
const LONDON_CITIES = ['London'];
const WINDSOR_CITIES = ['Windsor', 'Tecumseh', 'LaSalle', 'Amherstburg', 'Leamington', 'Essex', 'Kingsville', 'Belle River'];
const KW_CITIES = ['Kitchener', 'Waterloo', 'Cambridge', 'Guelph', 'Elmira', 'New Hamburg', 'Ayr', 'Breslau', 'Baden', 'New Dundee', 'Preston', 'Hespeler', 'Rockwood', 'Fergus', 'Elora', 'St. Jacobs', 'Conestogo', 'Guelph Eramosa'];
const KINGSTON_CITIES = ['Kingston', 'Amherstview', 'Gananoque', 'Napanee', 'Verona', 'Sydenham'];
const BARRIE_CITIES = ['Barrie', 'Angus', 'Borden', 'Alliston', 'Stayner', 'Wasaga Beach', 'Collingwood', 'Creemore', 'Thornton'];

const KELTOWNA_CITIES = ['Kelowna', 'West Kelowna', 'Vernon', 'Penticton', 'Lake Country', 'Winfield', 'Oyama', 'Naramata', 'Summerland', 'Oliver', 'Osoyoos', 'Armstrong', 'Enderby', 'Salmon Arm', 'Sicamous', 'Revelstoke'];
const VANCOUVER_CITIES = ['Vancouver', 'Burnaby', 'Richmond', 'Surrey', 'Coquitlam', 'Port Moody', 'Port Coquitlam', 'New Westminster', 'North Vancouver', 'West Vancouver', 'Delta', 'Langley', 'Abbotsford', 'Chilliwack', 'Mission', 'Maple Ridge', 'Pitt Meadows', 'Tsawwassen', 'Ladner', 'White Rock', 'Cloverdale', 'Aldergrove', 'Fort Langley', 'Anmore', 'Belcarra', 'Lions Bay', 'Bowen Island', 'Squamish', 'Whistler'];
const VICTORIA_CITIES = ['Victoria', 'Saanich', 'Esquimalt', 'Oak Bay', 'Langford', 'Colwood', 'Sidney', 'Central Saanich', 'North Saanich', 'Highlands', 'Metchosin', 'View Royal', 'Sooke', 'Duncan', 'Nanaimo', 'Port Alberni', 'Courtenay', 'Comox', 'Campbell River', 'Parksville', 'Qualicum'];

const CALGARY_CITIES = ['Calgary', 'Airdrie', 'Cochrane', 'Okotoks', 'Chestermere', 'Strathmore', 'High River'];
const EDMONTON_CITIES = ['Edmonton', 'St. Albert', 'Sherwood Park', 'Spruce Grove', 'Stony Plain', 'Fort Saskatchewan', 'Leduc', 'Beaumont', 'Devon', 'Morinville', 'Gibbons'];

const TERRITORY_MAP = [
  ['GTA', GTA_CITIES],
  ['Hamilton', HAMILTON_CITIES],
  ['Niagara', NIAGARA_CITIES],
  ['Ottawa', OTTAWA_CITIES],
  ['London', LONDON_CITIES],
  ['Windsor', WINDSOR_CITIES],
  ['Kitchener-Waterloo', KW_CITIES],
  ['Kingston', KINGSTON_CITIES],
  ['Barrie', BARRIE_CITIES],
  ['Kelowna', KELTOWNA_CITIES],
  ['Vancouver', VANCOUVER_CITIES],
  ['Victoria', VICTORIA_CITIES],
  ['Calgary', CALGARY_CITIES],
  ['Edmonton', EDMONTON_CITIES],
];

const PROVINCE_FALLBACK = {
  'Ontario': 'Other Ontario',
  'British Columbia': 'Other BC',
  'Alberta': 'Other Alberta',
};

function normalize(s) {
  return (s || '').toUpperCase().replace(/[^A-Z\s,.-]/g, ' ').replace(/\s+/g, ' ').trim();
}

function containsCity(text, city) {
  const t = ` ${normalize(text)} `;
  const c = normalize(city).replace(/[.]/g, '\\.');
  return new RegExp(`(^|\\s|,)${c}(\\s|,|$)`).test(t);
}

export function getJobTerritory(q) {
  const haystack = `${q.customer_address || ''} ${q.store_name || ''} ${q.region || ''}`;
  for (const [territory, cities] of TERRITORY_MAP) {
    if (cities.some(c => containsCity(haystack, c))) return territory;
  }
  const r = (q.region || '').trim();
  if (!r) return 'unassigned';
  return PROVINCE_FALLBACK[r] || r;
}