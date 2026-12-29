import type { Role } from '~/core/types';

/**
 * The sample company. All of it is invented. Edit it freely: the claims in
 * claims.ts use the ids on the left.
 */
export const sampleCompany = {
  name: 'Halloran Set & Stage',
  town: 'Albuquerque, New Mexico',
  currency: 'USD',
  timeZone: 'America/Denver',
  /** Claims above this need the owner as well. */
  ownerLimit: '500',
  /** In the sample it is always this moment. */
  now: '2026-05-29T10:20'
};

/** id: [name, role, manager's id, what they do] */
export const samplePeople: Record<string, [string, Role, string | null, string]> = {
  dee: ['Dee Halloran', 'owner', 'marisol', 'Founder'],
  marisol: ['Marisol Archuleta', 'manager', 'dee', 'Runs the shop'],
  theo: ['Theo Brandt', 'manager', 'dee', 'Runs the film unit'],
  inez: ['Inez Quintana', 'bookkeeper', 'dee', 'Keeps the books'],
  nico: ['Nico Baca', 'employee', 'marisol', 'Carpenter'],
  ruthann: ['Ruth Ann Skelton', 'employee', 'marisol', 'Lead carpenter'],
  omar: ['Omar Haddad', 'employee', 'marisol', 'Welder'],
  priya: ['Priya Raman', 'employee', 'marisol', 'Lead scenic painter'],
  cole: ['Cole Whitaker', 'employee', 'marisol', 'Scenic painter'],
  lupe: ['Lupe Montaño', 'employee', 'marisol', 'Soft goods'],
  dale: ['Dale Krause', 'employee', 'marisol', 'Driver'],
  beatriz: ['Beatriz Lucero', 'employee', 'marisol', 'Runs the CNC'],
  sam: ['Sam Okafor', 'employee', 'marisol', 'Apprentice'],
  june: ['June Castellano', 'employee', 'theo', 'Props master'],
  walt: ['Walt Pickering', 'employee', 'theo', 'Touring carpenter'],
  hana: ['Hana Mori', 'employee', 'theo', 'Props buyer'],
  eli: ['Eli Trujillo', 'employee', 'theo', 'Leadman'],
  gabe: ['Gabe Silva', 'employee', 'theo', 'Swing'],
  tess: ['Tess Nakamura', 'employee', 'theo', 'Set dresser'],
  andre: ['Andre Fontaine', 'employee', 'theo', 'Locations'],
  kit: ['Kit Rosales', 'employee', 'theo', 'Shop assistant'],
  joss: ['Joss Abeyta', 'employee', 'theo', 'Greens and snow']
};

/** Who a visitor can be on the home page. */
export const sampleSeats = {
  employee: 'nico',
  manager: 'marisol',
  bookkeeper: 'inez'
} as const;

export const sampleProjects: Record<string, string> = {
  snow: 'First Snow',
  lantern: 'The Lantern Keepers',
  rio: 'Rio Norte, season 2',
  moons: 'Paper Moons tour',
  shop: 'Shop floor'
};

/** kind, code, from, rate, who typed it */
export const sampleRates: [
  'currency' | 'mileage' | 'allowance',
  string,
  string,
  string,
  string
][] = [
  ['mileage', '', '2026-01-01', '0.70', 'inez'],
  ['mileage', '', '2026-05-01', '0.725', 'inez'],
  ['allowance', '', '2026-01-01', '38', 'inez'],
  ['currency', 'CAD', '2026-05-01', '0.7312', 'inez']
];
