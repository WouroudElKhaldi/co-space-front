/**
 * The CoSpace logo: the name drawn in one even line. The "o" is a round table seen from above and a lamp glows over the "s".
 * It follows the text colour, and the table and lamp follow the theme's accent, so every colour theme gets its own logo.
 */
const LETTERS = [
  "M47.68 12.32A25 25 0 1 0 47.68 47.68", // c
  "M92 5A25 25 0 1 1 92 55A25 25 0 1 1 92 5", // o (the table's rim)
  "M160.34 8.66A12.5 12.5 0 1 0 151.5 30A12.5 12.5 0 1 1 142.66 51.34", // s
  "M186 0V100M216 5A25 25 0 1 1 216 55A25 25 0 1 1 216 5", // p
  "M283 5A25 25 0 1 1 283 55A25 25 0 1 1 283 5M308 0V60", // a
  "M372.68 12.32A25 25 0 1 0 372.68 47.68", // c
  "M394 30H444A25 25 0 1 0 436.68 47.68", // e
];

export function Wordmark() {
  return (
    <svg className="wm" viewBox="-6 -28 462 134" role="img" aria-label="CoSpace" fill="none">
      <g stroke="currentColor" strokeWidth="12">
        {LETTERS.map((d) => <path key={d} d={d} />)}
      </g>
      <g fill="var(--hot)">
        <circle cx="92" cy="30" r="11" />
        <path d="M137.5 -8A14 14 0 0 1 165.5 -8Z" />
      </g>
    </svg>
  );
}
