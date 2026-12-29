/**
 * The 24 paper receipts of the sample company. `scripts/receipts` draws each
 * one as a photo, and the claims take their amount, date, and shop from here,
 * so the paper and the data can't disagree. After a change, run
 * `pnpm receipts` to draw them again.
 */
export type Paper = {
  shop: string;
  lines: string[];
  date: string;
  time: string;
  currency?: 'CAD';
  /** [quantity, what, price each] */
  items: [number, string, string][];
  /** [label, amount], such as tax or a tip */
  extras: [string, string][];
  pay: string;
  foot: string;
  /** How the shop prints: a till roll, an old dot printer, or a form. */
  print: 'till' | 'dots' | 'form' | 'slip';
  /** What it was lying on when someone took the photo. */
  on:
    | 'plywood'
    | 'asphalt'
    | 'dash'
    | 'steel'
    | 'canvas'
    | 'concrete'
    | 'cardboard'
    | 'table';
};

export const papers: Record<string, Paper> = {
  r01: {
    shop: 'Cuatro Pinos Lumber',
    lines: ['4120 Broadway Pl SE', 'Albuquerque NM 87105'],
    date: '2026-03-03', time: '7:12 AM',
    items: [[24, '2x4x8 SPF stud', '4.18'], [3, 'Birch ply 3/4 4x8', '61.40']],
    extras: [['Tax 7.625%', '21.69']],
    pay: 'DEBIT ****2207', foot: 'Cut lumber is not returnable', print: 'dots', on: 'plywood'
  },
  r02: {
    shop: 'Tin Cup Hardware',
    lines: ['811 Fourth St NW', 'Albuquerque NM 87102'],
    date: '2026-03-05', time: '10:41 AM',
    items: [[2, 'Deck screw 3in 5lb', '27.99'], [4, 'Butt hinge 3in pr', '6.49'], [1, 'Wood glue 1 gal', '24.95']],
    extras: [['Tax 7.625%', '8.15']],
    pay: 'VISA ****0418', foot: 'Ask for Bernie', print: 'till', on: 'steel'
  },
  r03: {
    shop: 'Old Rail Paint & Supply',
    lines: ['Barelas Rd SW', 'Albuquerque NM 87102'],
    date: '2026-03-10', time: '8:26 AM',
    items: [[2, 'Flat blk scenic gal', '38.50'], [1, 'Raw umber qt', '19.75'], [1, 'Clear matte gal', '44.00']],
    extras: [['Tax 7.625%', '10.73']],
    pay: 'VISA ****7741', foot: 'Tinted paint is final sale', print: 'till', on: 'canvas'
  },
  r04: {
    shop: 'Cuatro Pinos Lumber',
    lines: ['4120 Broadway Pl SE', 'Albuquerque NM 87105'],
    date: '2026-03-17', time: '6:58 AM',
    items: [[16, '1x3x12 pine', '7.25'], [2, 'Lauan 1/4 4x8', '27.80']],
    extras: [['Tax 7.625%', '13.08']],
    pay: 'DEBIT ****5530', foot: 'Cut lumber is not returnable', print: 'dots', on: 'dash'
  },
  r05: {
    shop: 'Bluebird Motor Court',
    lines: ['Cerrillos Rd', 'Santa Fe NM 87507'],
    date: '2026-03-20', time: '9:05 AM',
    items: [[2, 'Night, room 14', '112.00']],
    extras: [['Lodgers tax 7%', '15.68'], ['Sales tax', '18.34']],
    pay: 'VISA ****9016', foot: 'Thank you, come back soon', print: 'form', on: 'table'
  },
  r06: {
    shop: 'Big Dipper Donuts',
    lines: ['Central Ave NE', 'Albuquerque NM 87106'],
    date: '2026-03-24', time: '5:47 AM',
    items: [[4, 'Dozen mixed', '9.64']],
    extras: [['Tax 7.625%', '2.94']],
    pay: 'CASH', foot: 'See you tomorrow', print: 'slip', on: 'dash'
  },
  r07: {
    shop: 'Second Act Display',
    lines: ['Mannequins & fixtures', 'Menaul Blvd NE', 'Albuquerque NM 87107'],
    date: '2026-04-01', time: '2:33 PM',
    items: [[1, 'Mannequin F seated', '264.81']],
    extras: [['Tax 7.625%', '20.19']],
    pay: 'VISA ****3382', foot: 'Hands sold separately', print: 'form', on: 'concrete'
  },
  r08: {
    shop: 'Powder & Frost FX',
    lines: ['Effects supply', 'Edith Blvd NE', 'Albuquerque NM 87113'],
    date: '2026-04-07', time: '11:20 AM',
    items: [[4, 'Paper snow 10 lb', '46.50']],
    extras: [['Tax 7.625%', '14.18']],
    pay: 'VISA ****6125', foot: 'Sweep dry. Do not eat.', print: 'till', on: 'asphalt'
  },
  r09: {
    shop: 'Juniper Street Fabrics',
    lines: ['Juniper St NE', 'Albuquerque NM 87110'],
    date: '2026-04-09', time: '1:15 PM',
    items: [[30, 'Muslin 108in yd', '5.85'], [2, 'Jute web 50yd', '14.20']],
    extras: [['Tax 7.625%', '15.55']],
    pay: 'DEBIT ****8890', foot: 'No returns on cut yardage', print: 'till', on: 'cardboard'
  },
  r10: {
    shop: 'Tin Cup Hardware',
    lines: ['811 Fourth St NW', 'Albuquerque NM 87102'],
    date: '2026-04-14', time: '3:52 PM',
    items: [[1, 'Impact driver 18V', '132.00']],
    extras: [['Tax 7.625%', '10.07']],
    pay: 'DEBIT ****5530', foot: 'Ask for Bernie', print: 'till', on: 'plywood'
  },
  r11: {
    shop: 'Cuatro Pinos Lumber',
    lines: ['4120 Broadway Pl SE', 'Albuquerque NM 87105'],
    date: '2026-04-16', time: '7:03 AM',
    items: [[12, 'Birch ply 3/4 4x8', '61.40'], [40, '2x4x8 SPF stud', '4.18'], [10, 'Poplar 1x6x10', '19.62']],
    extras: [['Tax 7.625%', '83.89']],
    pay: 'VISA ****0418', foot: 'Cut lumber is not returnable', print: 'dots', on: 'steel'
  },
  r12: {
    shop: 'La Mesa de Pilar',
    lines: ['Agua Fria St', 'Santa Fe NM 87501'],
    date: '2026-04-21', time: '8:34 PM',
    items: [[2, 'Enchiladas', '16.50'], [1, 'Carne adovada', '18.75'], [3, 'Horchata', '4.50'], [1, 'Sopaipillas', '9.00']],
    extras: [['Tax 8.1875%', '6.08'], ['Tip', '15.00']],
    pay: 'VISA ****1170', foot: 'Red, green, or both', print: 'slip', on: 'table'
  },
  r13: {
    shop: 'Comet Fuel Stop',
    lines: ['Exit 252, I-25', 'San Felipe NM'],
    date: '2026-04-22', time: '6:19 AM',
    items: [[1, 'Diesel 15.204 gal', '58.38']],
    extras: [],
    pay: 'VISA ****4406', foot: 'Pump 6. Drive safe.', print: 'till', on: 'dash'
  },
  r14: {
    shop: 'Old Rail Paint & Supply',
    lines: ['Barelas Rd SW', 'Albuquerque NM 87102'],
    date: '2026-04-27', time: '9:44 AM',
    items: [[3, 'Scenic white gal', '34.25'], [1, 'Aging glaze gal', '52.60']],
    extras: [['Tax 7.625%', '11.85']],
    pay: 'DEBIT ****3029', foot: 'Tinted paint is final sale', print: 'till', on: 'concrete'
  },
  r15: {
    shop: 'Bluebird Motor Court',
    lines: ['Cerrillos Rd', 'Santa Fe NM 87507'],
    date: '2026-05-01', time: '8:50 AM',
    items: [[2, 'Night, room 9', '142.40']],
    extras: [['Lodgers tax 7%', '19.94'], ['Sales tax', '23.26']],
    pay: 'VISA ****9016', foot: 'Thank you, come back soon', print: 'form', on: 'table'
  },
  r16: {
    shop: 'Blue Line Reprographics',
    lines: ['Lomas Blvd NW', 'Albuquerque NM 87102'],
    date: '2026-05-05', time: '4:08 PM',
    items: [[14, 'Drawing 24x36', '3.10'], [2, 'Foam board 30x40', '8.95']],
    extras: [['Tax 7.625%', '4.67']],
    pay: 'VISA ****2258', foot: 'Files kept for 30 days', print: 'till', on: 'cardboard'
  },
  r17: {
    shop: 'The Green Chair',
    lines: ['Diner', 'Cerrillos Rd', 'Santa Fe NM 87507'],
    date: '2026-05-12', time: '10:47 PM',
    items: [[1, 'Late plate ribeye', '38.50'], [1, 'Pie, slice', '6.25'], [1, 'Coffee', '3.40']],
    extras: [['Tax 8.1875%', '3.94'], ['Tip', '8.91']],
    pay: 'DEBIT ****5530', foot: 'Kitchen closes at 11', print: 'slip', on: 'table'
  },
  r18: {
    shop: 'Prairie Rope & Hardware',
    lines: ['Ninth Ave SE', 'Calgary AB T2G'],
    date: '2026-05-14', time: '9:31 AM',
    currency: 'CAD',
    items: [[6, 'Shackle 3/8 rated', '7.95'], [2, 'Tie line 600ft', '39.50']],
    extras: [['GST 5%', '6.34']],
    pay: 'VISA ****6673', foot: 'Prices in Canadian dollars', print: 'till', on: 'asphalt'
  },
  r19: {
    shop: 'Elbow River Motor Inn',
    lines: ['Macleod Trail SE', 'Calgary AB T2G'],
    date: '2026-05-15', time: '7:55 AM',
    currency: 'CAD',
    items: [[1, 'Night, room 22', '139.00']],
    extras: [['Tourism levy 4%', '5.56'], ['GST 5%', '7.23']],
    pay: 'VISA ****6673', foot: 'Prices in Canadian dollars', print: 'form', on: 'table'
  },
  r20: {
    shop: 'Cuatro Pinos Lumber',
    lines: ['4120 Broadway Pl SE', 'Albuquerque NM 87105'],
    date: '2026-05-19', time: '7:21 AM',
    items: [[4, 'MDF 1/2 4x8', '38.75'], [12, '1x4x8 pine', '6.10']],
    extras: [['Tax 7.625%', '17.40']],
    pay: 'VISA ****0418', foot: 'Cut lumber is not returnable', print: 'dots', on: 'plywood'
  },
  r21: {
    shop: 'Big Dipper Donuts',
    lines: ['Central Ave NE', 'Albuquerque NM 87106'],
    date: '2026-05-21', time: '5:52 AM',
    items: [[2, 'Dozen mixed', '9.64'], [1, 'Coffee box', '6.55']],
    extras: [['Tax 7.625%', '1.97']],
    pay: 'CASH', foot: 'See you tomorrow', print: 'slip', on: 'canvas'
  },
  r22: {
    shop: 'Juniper Street Fabrics',
    lines: ['Juniper St NE', 'Albuquerque NM 87110'],
    date: '2026-05-20', time: '11:36 AM',
    items: [[28, 'Velour blk 54in yd', '19.90'], [1, 'Drape chain 50ft', '31.40']],
    extras: [['Tax 7.625%', '44.88']],
    pay: 'VISA ****5087', foot: 'No returns on cut yardage', print: 'till', on: 'canvas'
  },
  r23: {
    shop: 'Tin Cup Hardware',
    lines: ['811 Fourth St NW', 'Albuquerque NM 87102'],
    date: '2026-05-28', time: '4:26 PM',
    items: [[1, 'Casters 4in, 4pk', '46.80'], [3, 'Carriage bolt bx', '9.15']],
    extras: [['Tax 7.625%', '5.66']],
    pay: 'DEBIT ****5530', foot: 'Ask for Bernie', print: 'till', on: 'asphalt'
  },
  r24: {
    shop: 'Comet Fuel Stop',
    lines: ['Exit 252, I-25', 'San Felipe NM'],
    date: '2026-04-07', time: '5:40 PM',
    items: [[1, 'Unleaded 13.110 gal', '43.13']],
    extras: [],
    pay: 'DEBIT ****7164', foot: 'Pump 2. Drive safe.', print: 'till', on: 'dash'
  }
};

const cents = (text: string) => Number(text.replace('.', ''));

export const paperSum = (paper: Paper) =>
  paper.items.reduce((sum, [count, , each]) => sum + count * cents(each), 0);

/** What the shop wrote at the bottom, in cents. */
export const paperTotal = (paper: Paper) =>
  paperSum(paper) + paper.extras.reduce((sum, [, amount]) => sum + cents(amount), 0);
