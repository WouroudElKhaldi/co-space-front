/**
 * The CoSpace logo, cut from the approved artwork. Two masks share one shape: the ink part takes the text colour (so dark
 * mode flips by itself) and the four panes take the theme's accent colour.
 */
export function Wordmark() {
  return (
    <span className="wm" role="img" aria-label="CoSpace">
      <i style={{ maskImage: "url(/brand/logo-ink.webp)", background: "currentColor" }} />
      <i style={{ maskImage: "url(/brand/logo-hot.webp)", background: "var(--hot)" }} />
    </span>
  );
}
