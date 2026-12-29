import { distanceText, unitWord } from './rules';
import { plural } from './text';
import type { Book, Expense } from './types';

/** "Motel · 2 nights · Rio Norte, season 2" */
export function lineSummary(book: Book, line: Expense): string {
  const category = book.categories.find((c) => c.id === line.categoryId);
  const project = line.splits
    .map((s) => book.projects.find((p) => p.id === s.projectId)?.name ?? '')
    .join(' and ');
  const extra = line.distanceTenths
    ? `${distanceText(line.distanceTenths)} ${unitWord(book.company.distanceUnit, line.distanceTenths)}`
    : line.days
      ? plural(line.days, 'day')
      : category?.asks === 'people'
        ? plural(line.people, 'person', 'people')
        : category?.asks === 'nights'
          ? plural(line.nights, 'night')
          : '';
  return [category?.name, extra, project].filter(Boolean).join(' · ');
}
