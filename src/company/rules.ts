/**
 * The rules a new company starts with, and the ones the sample uses.
 *
 * words    the rule in the company's own words. {limit} becomes the amount.
 * kind     how it is checked:
 *            'per person'    amount divided by the people at the table
 *            'per night'     amount divided by the nights
 *            'per line'      the whole amount
 *            'receipt over'  no receipt above this amount
 *            'days'          days between the receipt and sending it
 * category a category id from categories.ts, or leave it out for every line
 * limit    money as people write it ('45' or '45.50'), or a number of days
 *
 * A rule never stops anyone. It stands beside the line and asks for a reason.
 */
export type RuleKind =
  'per person' | 'per night' | 'per line' | 'receipt over' | 'days';

export type StarterRule = {
  id: string;
  words: string;
  kind: RuleKind;
  category?: string;
  limit: string;
};

export const starterRules: StarterRule[] = [
  {
    id: 'dinner-person',
    words: 'Dinner is up to {limit} a person.',
    kind: 'per person',
    category: 'dinner',
    limit: '45'
  },
  {
    id: 'motel-night',
    words: 'A motel room is up to {limit} a night.',
    kind: 'per night',
    category: 'motel',
    limit: '139'
  },
  {
    id: 'snack-run',
    words: 'A snack run is up to {limit}.',
    kind: 'per line',
    category: 'snacks',
    limit: '30'
  },
  {
    id: 'prop-price',
    words: 'Any 1 prop over {limit} needs a word about why.',
    kind: 'per line',
    category: 'props',
    limit: '250'
  },
  {
    id: 'tool-crib',
    words: 'Tools over {limit} come out of the tool crib first.',
    kind: 'per line',
    category: 'tools',
    limit: '150'
  },
  {
    id: 'keep-receipt',
    words: 'Keep the receipt for anything over {limit}.',
    kind: 'receipt over',
    limit: '25'
  },
  {
    id: 'on-time',
    words: 'Send it within {limit} days.',
    kind: 'days',
    limit: '45'
  }
];
