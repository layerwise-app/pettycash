/** An address on this site, or nothing. Never a link to somewhere else. */
export const inside = (to: unknown): string | undefined =>
  typeof to === 'string' && /^\/(dashboard|join)(\/[^\\]*)?$/.test(to) && !to.startsWith('//')
    ? to
    : undefined;
