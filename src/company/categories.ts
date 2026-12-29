/**
 * The categories a new company starts with, and the ones the sample uses.
 *
 * id       never change it once people have used the category
 * name     what people see
 * account  the bookkeeper's account code, filled in on every new line
 * asks     what the form asks for: 'people' (a meal), 'nights' (a room),
 *          'distance' (mileage), 'days' (daily allowance), or nothing
 */
export type StarterCategory = {
  id: string;
  name: string;
  account: string;
  asks?: 'people' | 'nights' | 'distance' | 'days';
};

export const starterCategories: StarterCategory[] = [
  { id: 'lumber', name: 'Lumber and sheet goods', account: '5010' },
  { id: 'hardware', name: 'Hardware', account: '5020' },
  { id: 'paint', name: 'Paint and finishes', account: '5030' },
  { id: 'props', name: 'Props and dressing', account: '5040' },
  { id: 'fabric', name: 'Fabric and soft goods', account: '5050' },
  { id: 'tools', name: 'Tools', account: '5060' },
  { id: 'dinner', name: 'Dinner', account: '6110', asks: 'people' },
  { id: 'snacks', name: 'Crew snacks', account: '6120' },
  { id: 'allowance', name: 'Daily allowance', account: '6130', asks: 'days' },
  { id: 'motel', name: 'Motel', account: '6200', asks: 'nights' },
  { id: 'mileage', name: 'Mileage', account: '6300', asks: 'distance' },
  { id: 'fuel', name: 'Fuel', account: '6310' },
  { id: 'parking', name: 'Parking and tolls', account: '6320' },
  { id: 'office', name: 'Office and print', account: '6400' }
];
