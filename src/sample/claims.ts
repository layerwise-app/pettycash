/**
 * The 140 sample expenses, as claims. Times are Albuquerque time.
 *
 * A line is 1 of:
 *   paper(receipt, what for, category, project, more)   from receipts.ts
 *   small(day, shop, what for, category, project, amount, more)
 *   drive(day, from, to, miles there and back, what for, project)
 *   away(day, days, what for, project)
 *
 * `state` is how far the claim got. `back` on a line sends that line back.
 */
export type SampleLine = {
  day: string;
  shop?: string;
  why: string;
  category: string;
  project: string;
  amount?: string;
  receipt?: string;
  currency?: string;
  people?: number;
  nights?: number;
  days?: number;
  from?: string;
  to?: string;
  miles?: string;
  reason?: string;
  statement?: string;
  /** [project, amount] pairs that add up to the total */
  split?: [string, string][];
  back?: { by: 'manager' | 'books'; why: string };
};
export type SampleClaim = {
  who: string;
  /** When it was sent. Missing means it is still a white sheet. */
  sent?: string;
  state:
    | 'draft'
    | 'manager'
    | 'owner'
    | 'books'
    | 'cleared'
    | 'batch 1'
    | 'batch 2'
    | 'batch 3'
    | 'batch 4';
  lines: SampleLine[];
  /** [who, when, what they wrote] */
  notes?: [string, string, string][];
};

type More = Partial<SampleLine>;
const paper = (receipt: string, why: string, category: string, project: string, more: More = {}): SampleLine =>
  ({ day: '', receipt, why, category, project, ...more });
const small = (day: string, shop: string, why: string, category: string, project: string, amount: string, more: More = {}): SampleLine =>
  ({ day, shop, why, category, project, amount, ...more });
const drive = (day: string, from: string, to: string, miles: string, why: string, project: string): SampleLine =>
  ({ day, from, to, miles, why, category: 'mileage', project });
const away = (day: string, days: number, why: string, project: string): SampleLine =>
  ({ day, days, why, category: 'allowance', project });

/** [batch, collected and exported, paid on (or still waiting)] */
export const sampleBatches: Record<string, [string, string?]> = {
  'batch 1': ['2026-04-02T15:10', '2026-04-03'],
  'batch 2': ['2026-05-04T14:25', '2026-05-05'],
  'batch 3': ['2026-05-26T16:40'],
  'batch 4': ['2026-05-28T11:05']
};

export const sampleClaims: SampleClaim[] = [
  {
    who: 'ruthann', sent: '2026-03-06T16:10', state: 'batch 1',
    lines: [
      paper('r01', 'Platforms for the lighthouse deck', 'lumber', 'lantern'),
      paper('r02', 'Screws and hinges, act 1 doors', 'hardware', 'lantern'),
      small('2026-03-06', 'Corner Bean', 'Coffee for the early crew', 'snacks', 'lantern', '18.40')
    ],
    notes: [['marisol', '2026-03-07T08:20', 'The deck looks great. My knees thank you for the third hinge.']]
  },
  {
    who: 'priya', sent: '2026-03-11T17:05', state: 'batch 1',
    lines: [
      paper('r03', 'Base coat for the lighthouse', 'paint', 'lantern'),
      small('2026-03-10', 'Old Rail Paint & Supply', '2 chip brushes and a liner', 'paint', 'lantern', '18.45'),
      drive('2026-03-11', 'Shop', 'Kiva Playhouse', '14', 'Color check under the real lights', 'lantern')
    ]
  },
  {
    who: 'june', sent: '2026-03-13T18:31', state: 'batch 1',
    lines: [
      small('2026-03-12', 'Second Hand Rose', 'Brass lantern, dented', 'props', 'lantern', '22.50'),
      small('2026-03-12', 'Second Hand Rose', 'Box of old keys', 'props', 'lantern', '14.00'),
      small('2026-03-13', 'Thrift on Fourth', 'Captain’s chair cushion', 'fabric', 'lantern', '19.75'),
      small('2026-03-13', 'Lot 9, Gold Ave', 'Parking, prop run', 'parking', 'lantern', '6.00')
    ]
  },
  {
    who: 'dale', sent: '2026-03-14T15:20', state: 'batch 1',
    lines: [
      drive('2026-03-10', 'Shop', 'Cuatro Pinos Lumber', '11', 'Sheet goods run', 'lantern'),
      drive('2026-03-11', 'Shop', 'Kiva Playhouse', '14', 'Deck, load 1', 'lantern'),
      drive('2026-03-12', 'Shop', 'Kiva Playhouse', '14', 'Deck, load 2', 'lantern'),
      drive('2026-03-13', 'Shop', 'Santa Fe stages', '128', 'Flats for the cantina', 'rio')
    ]
  },
  {
    who: 'nico', sent: '2026-03-18T16:44', state: 'batch 1',
    lines: [
      paper('r04', 'Trim for the cantina windows', 'lumber', 'rio'),
      small('2026-03-17', 'Big Dipper Donuts', '2 dozen, glue-up morning', 'snacks', 'rio', '21.60'),
      drive('2026-03-18', 'Shop', 'Santa Fe stages', '128', 'Fit the windows', 'rio')
    ]
  },
  {
    who: 'eli', sent: '2026-03-23T09:12', state: 'batch 1',
    lines: [
      paper('r05', '2 nights, cantina load-in', 'motel', 'rio', { nights: 2 }),
      away('2026-03-18', 3, 'Cantina load-in', 'rio'),
      drive('2026-03-20', 'Shop', 'Santa Fe stages', '128', 'There and back with the hand tools', 'rio'),
      small('2026-03-19', 'Railyard Garage', 'Overnight parking for the van', 'parking', 'rio', '8.00')
    ]
  },
  {
    who: 'beatriz', sent: '2026-03-25T07:50', state: 'batch 1',
    lines: [
      paper('r06', '4 dozen for the volunteer paint day', 'snacks', 'lantern', {
        reason: '26 volunteers came instead of 12. They painted the whole cyc before noon.'
      }),
      small('2026-03-24', 'Corner Bean', '2 coffee boxes, same paint day', 'snacks', 'lantern', '24.00')
    ],
    notes: [
      ['marisol', '2026-03-25T09:02', 'Best 41 dollars this company ever spent.'],
      ['beatriz', '2026-03-25T09:15', 'One of them asked if we do birthdays.']
    ]
  },
  {
    who: 'omar', sent: '2026-03-27T16:02', state: 'batch 1',
    lines: [
      small('2026-03-26', 'Duke City Welding', 'MIG tips and a nozzle', 'tools', 'rio', '23.10'),
      small('2026-03-26', 'Tin Cup Hardware', 'Gloves, the old pair caught fire', 'tools', 'shop', '17.95'),
      drive('2026-03-27', 'Shop', 'Duke City Welding', '9', 'Gas swap', 'shop')
    ],
    notes: [['marisol', '2026-03-27T17:30', 'Were you wearing them?']]
  },
  {
    who: 'kit', sent: '2026-03-30T17:26', state: 'batch 1',
    lines: [
      small('2026-03-27', 'Lot 9, Gold Ave', 'Parking, pickup at the print shop', 'parking', 'shop', '5.00'),
      small('2026-03-28', 'Big Dipper Donuts', 'Donuts, strike day', 'snacks', 'lantern', '19.80'),
      small('2026-03-28', 'Tin Cup Hardware', 'Gaffer tape, 1 roll', 'hardware', 'lantern', '12.40'),
      small('2026-03-28', 'Lucky Mart', 'Ice for the coolers', 'snacks', 'lantern', '7.98')
    ]
  },
  {
    who: 'hana', sent: '2026-04-03T10:48', state: 'batch 2',
    lines: [
      paper('r07', 'Mannequin for the shop window scene', 'props', 'snow', {
        reason: 'Rental was $90 a week for 6 weeks. Now we own her. Her name is Denise.'
      }),
      small('2026-04-02', 'Wig Alley', 'Wig for the mannequin', 'props', 'snow', '24.50'),
      drive('2026-04-01', 'Shop', 'Second Act Display', '12', 'Pick up the mannequin', 'snow')
    ],
    notes: [
      ['theo', '2026-04-03T11:30', 'Denise is in the passenger seat of the van and I have aged 10 years.'],
      ['hana', '2026-04-03T11:41', 'She has her seat belt on. Safety first.']
    ]
  },
  {
    who: 'joss', sent: '2026-04-08T15:37', state: 'batch 2',
    lines: [
      paper('r08', '40 pounds of paper snow', 'props', 'snow'),
      small('2026-04-07', 'Tin Cup Hardware', 'Snow shovel, used indoors', 'tools', 'snow', '21.00'),
      small('2026-04-07', 'Tin Cup Hardware', '2 tarps to catch the snow', 'hardware', 'snow', '18.90'),
      drive('2026-04-07', 'Shop', 'Powder & Frost FX', '16', 'Snow run, in April, in short sleeves', 'snow')
    ],
    notes: [['theo', '2026-04-08T16:20', 'We will be finding this in our shoes until 2030.']]
  },
  {
    who: 'lupe', sent: '2026-04-10T12:15', state: 'batch 2',
    lines: [
      paper('r09', 'Muslin and webbing for the big drop', 'fabric', 'lantern'),
      small('2026-04-09', 'Juniper Street Fabrics', 'Heavy thread, 3 spools', 'fabric', 'lantern', '11.20'),
      small('2026-04-09', 'Juniper Street Fabrics', 'Machine needles', 'fabric', 'shop', '8.75')
    ]
  },
  {
    who: 'sam', sent: '2026-04-14T07:22', state: 'batch 2',
    lines: [
      small('2026-04-13', 'Big Dipper Donuts', 'Donuts, I was told it is tradition', 'snacks', 'shop', '24.20'),
      small('2026-04-13', 'Tin Cup Hardware', 'Sandpaper, 80 and 120', 'hardware', 'snow', '16.30'),
      drive('2026-04-13', 'Shop', 'Tin Cup Hardware', '6', 'Hardware run', 'snow')
    ],
    notes: [
      ['marisol', '2026-04-14T08:05', 'Who told you that?'],
      ['sam', '2026-04-14T08:06', 'Everybody.']
    ]
  },
  {
    who: 'nico', sent: '2026-04-15T17:18', state: 'batch 2',
    lines: [
      paper('r10', 'Driver, the shop one died mid-install', 'tools', 'snow'),
      small('2026-04-14', 'Tin Cup Hardware', 'Bit set to go with it', 'tools', 'snow', '23.90')
    ]
  },
  {
    who: 'ruthann', sent: '2026-04-17T08:03', state: 'batch 2',
    lines: [
      paper('r11', 'Sheet goods for 2 sets', 'lumber', 'snow', {
        split: [['snow', '760.00'], ['rio', '424.09']]
      }),
      drive('2026-04-16', 'Shop', 'Cuatro Pinos Lumber', '11', '2 trips, it did not fit in 1', 'snow')
    ],
    notes: [['dee', '2026-04-17T15:48', 'Fine by me. Next time let’s ask them for the contractor price.']]
  },
  {
    who: 'theo', sent: '2026-04-22T09:40', state: 'batch 2',
    lines: [
      paper('r12', 'Dinner with Eli and Andre, long day', 'dinner', 'rio', { people: 3 }),
      small('2026-04-21', 'Railyard Garage', 'Parking, 12 hours', 'parking', 'rio', '9.00'),
      drive('2026-04-21', 'Shop', 'Santa Fe stages', '128', 'Walkthrough with the art director', 'rio')
    ]
  },
  {
    who: 'walt', sent: '2026-04-23T18:12', state: 'batch 2',
    lines: [
      paper('r13', 'Diesel for the box truck', 'fuel', 'moons'),
      small('2026-04-22', 'Thrift on Fourth', 'Suitcases for the station scene', 'props', 'moons', '15.00'),
      small('2026-04-22', 'Thrift on Fourth', 'Umbrellas, 6', 'props', 'moons', '22.00'),
      small('2026-04-23', 'Lucky Mart', 'Water for the load-out', 'snacks', 'moons', '9.50')
    ]
  },
  {
    who: 'dale', sent: '2026-04-24T16:55', state: 'batch 2',
    lines: [
      drive('2026-04-20', 'Shop', 'Santa Fe stages', '128', 'Snow set, load 1', 'snow'),
      drive('2026-04-21', 'Shop', 'Santa Fe stages', '128', 'Snow set, load 2', 'snow'),
      drive('2026-04-22', 'Shop', 'Santa Fe stages', '128', 'Forgot the door', 'snow'),
      drive('2026-04-24', 'Shop', 'Kiva Playhouse', '14', 'Return the borrowed risers', 'lantern'),
      small('2026-04-22', 'Railyard Garage', 'Parking while we hung the door', 'parking', 'snow', '4.00')
    ],
    notes: [['marisol', '2026-04-24T17:20', 'Thank you for writing “forgot the door” and not “additional logistics”.']]
  },
  {
    who: 'cole', sent: '2026-04-28T15:30', state: 'batch 2',
    lines: [
      paper('r14', 'White and glaze for the ice wall', 'paint', 'snow'),
      small('2026-04-27', 'Old Rail Paint & Supply', 'Roller covers, 6', 'paint', 'snow', '22.80'),
      small('2026-04-27', 'Old Rail Paint & Supply', 'Drop cloth', 'paint', 'shop', '19.40')
    ]
  },
  {
    who: 'tess', sent: '2026-04-29T11:11', state: 'batch 2',
    lines: [
      small('2026-04-28', 'Second Hand Rose', 'Reading lamp, green glass', 'props', 'moons', '20.00'),
      small('2026-04-28', 'Second Hand Rose', '4 picture frames', 'props', 'moons', '18.00'),
      small('2026-04-29', 'Big Dipper Donuts', 'Donuts for the dressing crew', 'snacks', 'moons', '23.40')
    ]
  },
  {
    who: 'eli', sent: '2026-05-02T10:26', state: 'batch 3',
    lines: [
      paper('r15', '2 nights, snow set install', 'motel', 'snow', {
        nights: 2,
        reason: 'Art market weekend. Every other room in town was $220 or already taken.'
      }),
      away('2026-04-29', 3, 'Snow set install', 'snow'),
      drive('2026-05-01', 'Shop', 'Santa Fe stages', '128', 'There and back with the fog machine', 'snow'),
      small('2026-04-30', 'Railyard Garage', 'Overnight parking', 'parking', 'snow', '16.00')
    ]
  },
  {
    who: 'gabe', sent: '2026-05-04T08:47', state: 'batch 3',
    lines: [
      away('2026-05-01', 2, 'Snow set, shoot days', 'snow'),
      drive('2026-05-02', 'Shop', 'Santa Fe stages', '128', 'Standby for the shoot', 'snow'),
      small('2026-05-01', 'Lucky Mart', 'Ice, for the ice wall to look wet', 'props', 'snow', '11.96'),
      small('2026-05-02', 'Lucky Mart', 'AA batteries, 24', 'hardware', 'snow', '21.30')
    ]
  },
  {
    who: 'june', sent: '2026-05-06T13:58', state: 'batch 3',
    lines: [
      paper('r16', 'Drawings and foam board for the pitch', 'office', 'moons'),
      small('2026-05-05', 'Second Hand Rose', 'Telescope, does not work, perfect', 'props', 'moons', '24.80'),
      small('2026-05-05', 'Thrift on Fourth', 'Sheet music, a whole box', 'props', 'moons', '13.25')
    ]
  },
  {
    who: 'andre', sent: '2026-05-07T17:49', state: 'batch 3',
    lines: [
      drive('2026-05-04', 'Shop', 'Madrid, NM', '94', 'Scout the ghost town', 'rio'),
      drive('2026-05-05', 'Shop', 'Cerrillos, NM', '86', 'Scout the other ghost town', 'rio'),
      drive('2026-05-06', 'Shop', 'Santa Fe stages', '128', 'Show Theo the photos', 'rio'),
      small('2026-05-06', 'Railyard Garage', 'Parking', 'parking', 'rio', '12.00'),
      small('2026-05-04', 'Mine Road Coffee', 'Coffee and pie for the landowner', 'snacks', 'rio', '18.60')
    ]
  },
  {
    who: 'priya', sent: '2026-05-11T16:36', state: 'batch 3',
    lines: [
      small('2026-05-08', 'Old Rail Paint & Supply', 'Crackle glaze', 'paint', 'moons', '21.90'),
      small('2026-05-08', 'Lucky Mart', 'Sponges, 20', 'paint', 'moons', '14.10'),
      drive('2026-05-11', 'Shop', 'Old Rail Paint & Supply', '7', 'More glaze, the moon is large', 'moons')
    ]
  },
  {
    who: 'nico', sent: '2026-05-13T08:21', state: 'batch 3',
    lines: [
      paper('r17', 'Dinner after the cantina repair', 'dinner', 'rio', {
        reason: 'We finished at 10:30 PM and this was the only kitchen still open.'
      }),
      drive('2026-05-12', 'Shop', 'Santa Fe stages', '128', 'Fix the cantina bar before call time', 'rio'),
      small('2026-05-12', 'Railyard Garage', 'Parking', 'parking', 'rio', '6.00')
    ],
    notes: [
      ['marisol', '2026-05-13T09:10', 'You earned the pie. Go home early today.'],
      ['nico', '2026-05-13T09:12', 'The pie was the best part.']
    ]
  },
  {
    who: 'omar', sent: '2026-05-14T15:08', state: 'batch 3',
    lines: [
      small('2026-05-13', 'Duke City Welding', 'Welding wire, 2 lb', 'tools', 'moons', '24.10'),
      small('2026-05-14', 'Big Dipper Donuts', 'Donuts, for morale', 'snacks', 'moons', '22.60')
    ],
    notes: [['marisol', '2026-05-14T15:40', 'Whose morale?']]
  },
  {
    who: 'dale', sent: '2026-05-18T16:14', state: 'batch 4',
    lines: [
      drive('2026-05-14', 'Shop', 'Kiva Playhouse', '14', 'Moon, first half', 'moons'),
      drive('2026-05-15', 'Shop', 'Kiva Playhouse', '14', 'Moon, second half', 'moons'),
      drive('2026-05-18', 'Shop', 'Santa Fe stages', '128', 'Bring back the ice wall', 'snow')
    ]
  },
  {
    who: 'kit', sent: '2026-05-18T17:52', state: 'batch 4',
    lines: [
      small('2026-05-15', 'Big Dipper Donuts', 'Donuts, moon day', 'snacks', 'moons', '23.90'),
      small('2026-05-18', 'Mesa Camp Supply', 'Cooler for the van', 'hardware', 'shop', '34.00', {
        statement: 'The receipt was in the old cooler. The old cooler is at the dump. I paid $34.00 in cash.'
      })
    ],
    notes: [['theo', '2026-05-19T08:35', 'I believe every word of this.']]
  },
  {
    who: 'walt', sent: '2026-05-19T14:22', state: 'books',
    lines: [
      paper('r18', 'Rigging for the moon, Calgary stop', 'hardware', 'moons'),
      paper('r19', '1 night in Calgary', 'motel', 'moons'),
      small('2026-05-14', 'Bow Street Coffee', 'Coffee for the local crew', 'snacks', 'moons', '21.85', { currency: 'CAD' }),
      away('2026-05-14', 2, 'Calgary stop', 'moons')
    ],
    notes: [
      ['theo', '2026-05-20T08:12', 'These are Canadian dollars, Inez. Walt already has the accent.'],
      ['inez', '2026-05-21T09:33', 'I typed the May rate this morning. Welcome home, Walt.']
    ]
  },
  {
    who: 'hana', sent: '2026-05-19T16:38', state: 'cleared',
    lines: [
      small('2026-05-18', 'Second Hand Rose', 'Typewriter, missing the Q', 'props', 'moons', '24.00'),
      small('2026-05-18', 'Second Hand Rose', 'Rotary phone', 'props', 'moons', '22.00'),
      drive('2026-05-18', 'Shop', 'Second Hand Rose', '8', 'Prop run', 'moons')
    ]
  },
  {
    who: 'nico', sent: '2026-05-20T12:06', state: 'books',
    lines: [
      small('2026-05-19', 'Tin Cup Hardware', 'Corner braces, 12', 'hardware', 'moons', '24.60', {
        back: { by: 'manager', why: 'Weren’t these for the cantina? If so, move them to Rio Norte and send it again.' }
      }),
      small('2026-05-19', 'Tin Cup Hardware', 'Wood filler', 'hardware', 'moons', '9.85'),
      drive('2026-05-19', 'Shop', 'Tin Cup Hardware', '6', 'Hardware run', 'moons')
    ]
  },
  {
    who: 'marisol', sent: '2026-05-20T18:03', state: 'books',
    lines: [
      drive('2026-05-20', 'Shop', 'Santa Fe stages', '128', 'Budget meeting for season 2', 'rio'),
      away('2026-05-20', 1, 'Budget meeting for season 2', 'rio')
    ]
  },
  {
    who: 'ruthann', sent: '2026-05-21T07:35', state: 'manager',
    lines: [
      paper('r20', 'Shelves for the paint room', 'lumber', 'shop'),
      drive('2026-05-19', 'Shop', 'Cuatro Pinos Lumber', '11', 'Pick up the shelves', 'shop')
    ]
  },
  {
    who: 'lupe', sent: '2026-05-21T10:19', state: 'owner',
    lines: [
      paper('r22', 'Black velour for the night sky', 'fabric', 'moons'),
      small('2026-05-20', 'Juniper Street Fabrics', 'Tie line, 1 spool', 'fabric', 'moons', '18.30')
    ],
    notes: [['lupe', '2026-05-21T10:21', 'It is a lot of velour. It is also a lot of night.']]
  },
  {
    who: 'beatriz', sent: '2026-05-21T15:44', state: 'manager',
    lines: [paper('r21', 'Donuts and coffee, CNC training', 'snacks', 'shop')],
    notes: [['beatriz', '2026-05-21T15:45', 'Under $30 this time. I counted.']]
  },
  {
    who: 'cole', sent: '2026-05-22T09:27', state: 'manager',
    lines: [
      small('2026-05-21', 'Old Rail Paint & Supply', 'Stencil brushes', 'paint', 'moons', '17.60'),
      drive('2026-05-21', 'Shop', 'Old Rail Paint & Supply', '7', 'Brush run', 'moons')
    ]
  },
  {
    who: 'sam', sent: '2026-05-22T16:50', state: 'manager',
    lines: [
      small('2026-05-22', 'Lot 9, Gold Ave', 'Parking, the van', 'parking', 'moons', '12.00'),
      small('2026-05-22', 'Lot 9, Gold Ave', 'Parking, the box truck', 'parking', 'moons', '12.00')
    ],
    notes: [['sam', '2026-05-22T16:52', 'It looks like I sent this twice. We really had 2 trucks there.']]
  },
  {
    who: 'joss', sent: '2026-05-25T11:33', state: 'books',
    lines: [
      small('2026-05-22', 'Mesa Camp Supply', 'Leaf blower rental, snow cleanup', 'tools', 'snow', '24.00'),
      small('2026-05-22', 'Lucky Mart', 'Trash bags. The snow is winning.', 'hardware', 'snow', '13.49', {
        back: { by: 'books', why: 'The day looks off by 1. Your blower rental says Thursday, May 21. Can you check?' }
      })
    ]
  },
  {
    who: 'omar', sent: '2026-05-26T08:15', state: 'manager',
    lines: [
      small('2026-05-22', 'Duke City Welding', 'Grinding discs, 5', 'tools', 'shop', '19.25'),
      drive('2026-05-22', 'Shop', 'Duke City Welding', '9', 'Disc run', 'shop')
    ]
  },
  {
    who: 'nico', sent: '2026-05-26T12:40', state: 'manager',
    lines: [
      paper('r20', 'Lumber for the paint room shelves', 'lumber', 'shop'),
      small('2026-05-22', 'Tin Cup Hardware', 'Shelf pins', 'hardware', 'shop', '14.20')
    ]
  },
  {
    who: 'priya', sent: '2026-05-26T17:29', state: 'manager',
    lines: [
      small('2026-05-26', 'Old Rail Paint & Supply', 'Silver leaf, 1 book', 'paint', 'moons', '23.75'),
      small('2026-05-26', 'Lucky Mart', 'Sponges again', 'paint', 'moons', '14.10')
    ],
    notes: [['priya', '2026-05-26T17:31', 'The moon ate the first 20 sponges.']]
  },
  {
    who: 'dale', sent: '2026-05-27T07:58', state: 'manager',
    lines: [
      drive('2026-05-26', 'Shop', 'Santa Fe stages', '128', 'Paper Moons, truck 1', 'moons'),
      small('2026-05-26', 'Lucky Mart', 'Bungee cords', 'hardware', 'moons', '16.75')
    ]
  },
  {
    who: 'tess', sent: '2026-05-27T10:02', state: 'manager',
    lines: [
      small('2026-05-26', 'Thrift on Fourth', 'Curtains, sun-faded just right', 'fabric', 'moons', '17.00'),
      small('2026-05-26', 'Thrift on Fourth', 'Ashtray, for a scene set in 1974', 'props', 'moons', '4.50')
    ]
  },
  {
    who: 'lupe', sent: '2026-05-27T14:46', state: 'manager',
    lines: [small('2026-05-26', 'Juniper Street Fabrics', 'Grommets, 100', 'fabric', 'moons', '22.40')]
  },
  {
    who: 'cole', sent: '2026-05-28T09:09', state: 'manager',
    lines: [small('2026-05-27', 'Big Dipper Donuts', '2 dozen. It was my turn.', 'snacks', 'moons', '20.75')]
  },
  {
    who: 'gabe', sent: '2026-05-28T11:55', state: 'manager',
    lines: [
      small('2026-05-27', 'Tin Cup Hardware', 'Spike tape, 4 colors', 'hardware', 'moons', '18.60'),
      small('2026-05-27', 'Lucky Mart', 'Throat drops for the whole crew', 'snacks', 'moons', '11.40')
    ]
  },
  {
    who: 'sam', sent: '2026-05-28T13:37', state: 'manager',
    lines: [
      paper('r24', 'Gas for the shop van', 'fuel', 'shop', {
        reason: 'Found it in the van door while cleaning. Sorry. The van is very clean now.'
      })
    ]
  },
  {
    who: 'ruthann', sent: '2026-05-28T17:24', state: 'manager',
    lines: [
      small('2026-05-28', 'Corner Bean', 'Coffee, tech rehearsal', 'snacks', 'moons', '19.10'),
      drive('2026-05-28', 'Shop', 'Kiva Playhouse', '14', 'Tech rehearsal', 'moons')
    ]
  },
  {
    who: 'nico', state: 'draft',
    lines: [
      paper('r23', 'Casters for the rolling moon', 'hardware', 'moons'),
      small('2026-05-28', 'Big Dipper Donuts', 'Donuts, tech rehearsal', 'snacks', 'moons', '18.90'),
      drive('2026-05-28', 'Shop', 'Kiva Playhouse', '14', 'Fit the casters', 'moons')
    ]
  },
  {
    who: 'june', state: 'draft',
    lines: [small('2026-05-28', 'Second Hand Rose', 'Opera glasses', 'props', 'moons', '16.00')]
  },
  {
    who: 'kit', state: 'draft',
    lines: [
      small('2026-05-28', 'Lot 9, Gold Ave', 'Parking, print pickup', 'parking', 'moons', '5.00'),
      small('2026-05-28', 'Blue Line Reprographics', 'Programs, first 50', 'office', 'moons', '22.35')
    ]
  }
];
