/**
 * The CoSpace logo: the name drawn in one even, heavy line. An orange dome sits inside the "o" like a desk lamp
 * under an arched window. The name follows the text colour and the dome follows the theme's accent,
 * so every colour theme gets its own logo and dark mode flips by itself.
 */
const LETTERS = [
  "M56.83 16.68A28.5 28.5 0 1 0 56.83 53.32", // c
  "M104 6.5A28.5 28.5 0 1 1 104 63.5A28.5 28.5 0 1 1 104 6.5", // o
  "M178.17 11.59A14.25 14.25 0 1 0 167.25 35A14.25 14.25 0 1 1 156.33 58.41", // s
  "M201.5 0V105M230 6.5A28.5 28.5 0 1 1 230 63.5A28.5 28.5 0 1 1 230 6.5", // p
  "M307 6.5A28.5 28.5 0 1 1 307 63.5A28.5 28.5 0 1 1 307 6.5M335.5 0V70", // a
  "M405.83 16.68A28.5 28.5 0 1 0 405.83 53.32", // c
  "M424.5 35H481.5A28.5 28.5 0 1 0 474.83 53.32", // e
];

export function Wordmark() {
  return (
    <svg className="wm" viewBox="-4 -4 492 113" role="img" aria-label="CoSpace" fill="none">
      <g stroke="currentColor" strokeWidth="13">
        {LETTERS.map((d) => <path key={d} d={d} />)}
      </g>
      <path d="M90 50A14 14 0 0 1 118 50Z" fill="var(--hot)" />
    </svg>
  );
}
