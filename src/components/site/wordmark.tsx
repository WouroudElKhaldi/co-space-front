/**
 * The CoSpace logo: the name drawn in one heavy, squared line. The "Co" holds two small orange squares, a desk and a network of
 * desks, joined by thin lines. The name follows the text colour and the orange follows the theme's accent, so every colour
 * theme gets its own logo and dark mode flips by itself.
 */
const LETTERS = [
  "M63.5 6.5H26.5A20 20 0 0 0 6.5 26.5V43.5A20 20 0 0 0 26.5 63.5H63.5", // c
  "M106.5 6.5H123.5A20 20 0 0 1 143.5 26.5V43.5A20 20 0 0 1 123.5 63.5H106.5A20 20 0 0 1 86.5 43.5V26.5A20 20 0 0 1 106.5 6.5Z", // o
  "M223.5 6.5H180.75A14.25 14.25 0 0 0 166.5 20.75A14.25 14.25 0 0 0 180.75 35H209.25A14.25 14.25 0 0 1 223.5 49.25A14.25 14.25 0 0 1 209.25 63.5H166.5", // s
  "M244.5 0V105M264.5 6.5H281.5A20 20 0 0 1 301.5 26.5V43.5A20 20 0 0 1 281.5 63.5H264.5A20 20 0 0 1 244.5 43.5V26.5A20 20 0 0 1 264.5 6.5Z", // p
  "M342.5 6.5H359.5A20 20 0 0 1 379.5 26.5V43.5A20 20 0 0 1 359.5 63.5H342.5A20 20 0 0 1 322.5 43.5V26.5A20 20 0 0 1 342.5 6.5ZM379.5 0V70", // a
  "M457.5 6.5H420.5A20 20 0 0 0 400.5 26.5V43.5A20 20 0 0 0 420.5 63.5H457.5", // c
  "M478.5 35H535.5V26.5A20 20 0 0 0 515.5 6.5H498.5A20 20 0 0 0 478.5 26.5V43.5A20 20 0 0 0 498.5 63.5H535.5", // e
];

export function Wordmark() {
  return (
    <svg className="wm" viewBox="-4 -4 542 113" role="img" aria-label="CoSpace" fill="none">
      <g stroke="currentColor" strokeWidth="13">
        {LETTERS.map((d) => <path key={d} d={d} />)}
      </g>
      <g fill="var(--hot)">
        <rect x="28" y="28" width="14" height="14" />
      <rect x="100.5" y="21.5" width="7" height="7" />
      <rect x="122.5" y="24.5" width="7" height="7" />
      <rect x="112.5" y="42.5" width="7" height="7" />
      </g>
      <path d="M42 35L104 25L126 28L116 46ZM104 25L116 46" stroke="var(--hot)" strokeWidth="2.2" />
    </svg>
  );
}
