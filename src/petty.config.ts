/**
 * Everything a company may want to change about Petty Cash, in one file.
 * Colors and fonts end up as CSS variables on every page. Limits are checked
 * on the server and in the browser. Turn a part off to hide it everywhere.
 */
export type PettyConfig = {
  name: string;
  line: string;
  description: string;
  colors: {
    /** The desk under the sheets. */
    desk: string;
    /** White is yours. */
    white: string;
    /** Yellow is with your manager. */
    yellow: string;
    /** Pink is with the bookkeeper. */
    pink: string;
    /** Printed text. */
    print: string;
    /** Smaller printed text. Must reach 4.5:1 on all 3 sheets. */
    hint: string;
    /** What a person writes. */
    pen: string;
    /** Only for what is wrong. */
    wrong: string;
  };
  fonts: { amounts: string; text: string };
  limits: {
    /** Largest file a person can add, in bytes. */
    fileBytes: number;
    /** Most lines on 1 claim. */
    linesPerClaim: number;
    /** Emails a day for the whole app, counted in the database. */
    emailsPerDay: number;
    invitationDays: number;
    /** Lists ask for changes this often, never in a hidden tab. */
    refreshSeconds: number;
    /** Paid lines older than this stay out of a list until asked for. */
    monthsShown: number;
    /** Longest side of a stored receipt photo, in pixels. */
    photoPixels: number;
  };
  parts: {
    mileage: boolean;
    allowances: boolean;
    splits: boolean;
    foreignCurrencies: boolean;
    reports: boolean;
    offline: boolean;
  };
  /** What a new company starts with. The owner changes these in Settings. */
  newCompany: {
    currency: string;
    /** In the smallest unit of the currency: 50000 is $500.00. */
    ownerLimit: number;
    distanceUnit: 'mi' | 'km';
    /** Money per mile (or km) and per day, as people write them. */
    mileageRate: string;
    allowanceRate: string;
  };
};

export const petty: PettyConfig = {
  name: 'Petty Cash',
  line: 'Photograph the receipt, send it, and know when the money comes back.',
  description:
    'An expense app for small companies. Photograph the receipt, send it to your manager, and see who has it and when you get paid back.',
  colors: {
    desk: '#d5d9d4',
    white: '#ffffff',
    yellow: '#ffe669',
    pink: '#ffbfd0',
    print: '#14130f',
    hint: '#4a463d',
    pen: '#1238c8',
    wrong: '#ad001d'
  },
  fonts: {
    amounts: "'Hepta Slab Variable', 'Rockwell', Georgia, serif",
    text: "'Libre Franklin Variable', 'Franklin Gothic Medium', Arial, sans-serif"
  },
  limits: {
    fileBytes: 10 * 1024 * 1024,
    linesPerClaim: 100,
    emailsPerDay: 100,
    invitationDays: 7,
    refreshSeconds: 15,
    monthsShown: 13,
    photoPixels: 2000
  },
  parts: {
    mileage: true,
    allowances: true,
    splits: true,
    foreignCurrencies: true,
    reports: true,
    offline: true
  },
  newCompany: {
    currency: 'USD',
    ownerLimit: 50000,
    distanceUnit: 'mi',
    mileageRate: '0.725',
    allowanceRate: '38'
  }
};
