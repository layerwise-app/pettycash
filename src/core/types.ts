import type { RuleKind } from '~/company/rules';

export type { RuleKind };
export type Role = 'employee' | 'manager' | 'bookkeeper' | 'owner';
export const roles: Role[] = ['employee', 'manager', 'bookkeeper', 'owner'];

/**
 * Where 1 line is. White: draft, returned. Yellow: manager, owner.
 * Pink: books, cleared, batched, paid. A void line was taken out.
 */
export type Step =
  | 'draft'
  | 'returned'
  | 'manager'
  | 'owner'
  | 'books'
  | 'cleared'
  | 'batched'
  | 'paid'
  | 'void';

export type Sheet = 'white' | 'yellow' | 'pink';
export type CategoryAsks = 'people' | 'nights' | 'distance' | 'days' | null;

export type Company = {
  id: string;
  name: string;
  currency: string;
  timeZone: string;
  distanceUnit: 'mi' | 'km';
  ownerLimit: number;
  nextClaimNo: number;
  nextExportNo: number;
  csvColumns: string[];
  version: number;
  createdAt: number;
};
export type Member = {
  id: string;
  companyId: string;
  userId: string | null;
  name: string;
  email: string;
  role: Role;
  managerId: string | null;
  active: boolean;
  awayUntil: string | null;
  standInId: string | null;
  openedAt: number;
  createdAt: number;
};
export type Invitation = {
  id: string;
  companyId: string;
  email: string;
  role: Role;
  managerId: string | null;
  tokenHash: string;
  invitedBy: string;
  expiresAt: number;
  usedAt: number | null;
  canceledAt: number | null;
  createdAt: number;
};
export type Project = {
  id: string;
  companyId: string;
  name: string;
  active: boolean;
  sort: number;
};
export type Category = {
  id: string;
  companyId: string;
  name: string;
  account: string;
  asks: CategoryAsks;
  active: boolean;
  sort: number;
};
export type Rule = {
  id: string;
  companyId: string;
  words: string;
  kind: RuleKind;
  categoryId: string | null;
  limit: number;
  active: boolean;
  sort: number;
};
export type Claim = {
  id: string;
  companyId: string;
  memberId: string;
  no: number;
  sentAt: number;
};
export type Split = { projectId: string; amount: number };
/** A rule as it read when the line was sent. */
export type Flag = { ruleId: string; words: string; was: string };
export type Expense = {
  id: string;
  companyId: string;
  memberId: string;
  claimId: string | null;
  date: string;
  shop: string;
  purpose: string;
  categoryId: string;
  currency: string;
  amount: number;
  /** In the company's currency. Null until the month has a rate. */
  homeAmount: number | null;
  rateMicros: number | null;
  rateDate: string | null;
  rateBy: string | null;
  splits: Split[];
  people: number;
  nights: number;
  days: number;
  fromPlace: string;
  toPlace: string;
  distanceTenths: number;
  receiptId: string | null;
  statement: string;
  reason: string;
  flags: Flag[];
  /** Lines that share 1 receipt between people on purpose. */
  shareGroup: string | null;
  correctsId: string | null;
  step: Step;
  stepSince: number;
  ownerOk: boolean;
  returnReason: string;
  returnedBy: string | null;
  account: string;
  exportId: string | null;
  rev: number;
  createdAt: number;
};
export type Receipt = {
  id: string;
  companyId: string;
  memberId: string;
  hash: string;
  type: 'image/jpeg' | 'application/pdf';
  size: number;
  key: string;
  name: string;
  createdAt: number;
};
export type Approval = {
  id: string;
  companyId: string;
  claimId: string;
  expenseId: string;
  memberId: string;
  /** Whose pile it was, when someone stood in. */
  forId: string | null;
  step: 'manager' | 'owner' | 'books';
  decision: 'approved' | 'returned';
  note: string;
  amount: number;
  currency: string;
  at: number;
};
export type Comment = {
  id: string;
  companyId: string;
  claimId: string;
  expenseId: string | null;
  memberId: string;
  body: string;
  at: number;
};
/**
 * currency: 1 unit of `code` in company money, for the month of `from`.
 * mileage and allowance: money per mile and per day, from `from` onward.
 */
export type Rate = {
  id: string;
  companyId: string;
  kind: 'currency' | 'mileage' | 'allowance';
  code: string;
  from: string;
  micros: number;
  typedBy: string;
  at: number;
};
export type Batch = {
  id: string;
  companyId: string;
  no: number;
  status: 'open' | 'exported' | 'paid';
  createdBy: string;
  createdAt: number;
  exportedAt: number | null;
  paidOn: string | null;
  paidBy: string | null;
  rev: number;
};
export type Facts = {
  [key: string]: string | number | boolean | null | Split[];
};
export type Change = {
  id: string;
  companyId: string;
  /** What changed. With `seq` it is unique, so 2 people can't both win. */
  entity: string;
  entityId: string;
  seq: number;
  expenseId: string | null;
  memberId: string;
  kind: string;
  before: Facts | null;
  after: Facts | null;
  at: number;
};

/** A line that looks like another one, as much of it as the reader may see. */
export type Double = {
  lineId: string;
  otherId: string;
  why: 'facts' | 'file';
  /** The other line is in this book too. */
  open: boolean;
  who: string;
  date: string;
  shop: string;
  amount: number;
  currency: string;
};

/** Everything 1 company has, or the part of it 1 person may see. */
export type Book = {
  company: Company;
  members: Member[];
  projects: Project[];
  categories: Category[];
  rules: Rule[];
  claims: Claim[];
  expenses: Expense[];
  receipts: Receipt[];
  approvals: Approval[];
  comments: Comment[];
  rates: Rate[];
  exports: Batch[];
  changes: Change[];
  doubles: Double[];
};

/** Table names of a book, which are also the names used for writes. */
export type Tables = {
  members: Member;
  projects: Project;
  categories: Category;
  rules: Rule;
  claims: Claim;
  expenses: Expense;
  receipts: Receipt;
  approvals: Approval;
  comments: Comment;
  rates: Rate;
  exports: Batch;
  changes: Change;
};
