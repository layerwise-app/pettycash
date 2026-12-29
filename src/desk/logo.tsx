/** 3 copies and a slab P. The same drawing is in design/logo.svg. */
export const Logo = ({ size = 32 }: { size?: number }) => (
  <svg width={size} height={size} viewBox='0 0 64 64' aria-hidden='true' className='flex-none'>
    <path fill='var(--print)' d='M0 0h64v64H0z' />
    <path fill='var(--pink-sheet)' d='M20 17h38v41H20z' />
    <path fill='var(--print)' d='M12 9.5h41v43.5H12z' />
    <path fill='var(--yellow-sheet)' d='M13 11h38v41H13z' />
    <path fill='var(--print)' d='M5 4h41v43H5z' />
    <path fill='var(--white-sheet)' d='M6 5h38v41H6z' />
    <path
      fill='var(--print)'
      fillRule='evenodd'
      d='M12 11h17.5c6.4 0 10 3.7 10 9.3s-3.6 9.4-10 9.4H24.5V34.5H29V40H12V34.5h4.5V16.5H12zM24.5 16.5v7.7h4.2c2.2 0 3.3-1.4 3.3-3.85S30.9 16.5 28.7 16.5z'
    />
  </svg>
);
