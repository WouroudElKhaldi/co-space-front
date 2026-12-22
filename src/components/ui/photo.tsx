"use client";

import Image, { type ImageLoaderProps } from "next/image";

/** Unsplash resizes pictures itself, so those are asked for at the right size instead of going through our server. */
function loader({ src, width, quality }: ImageLoaderProps) {
  // Unsplash sends AVIF, which stays clean at a low quality; big files can go lower, since they are shown dense or far away.
  const q = quality ?? (width >= 1000 ? 50 : 60);
  // Photos an owner uploaded are already small, and our own server sends them as they are.
  if (src.startsWith("/api/")) return `${src}?w=${width}`;
  if (!src.startsWith("https://images.unsplash.com/")) return `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=${quality ?? 75}`;
  const join = src.includes("?") ? "&" : "?";
  return `${src}${join}w=${width}&q=${q}&auto=format&fit=crop`;
}

type Props = {
  src: string;
  /** leave empty for a picture that only decorates */
  alt?: string;
  /** how wide the picture is shown, so the browser downloads the right size */
  sizes?: string;
  priority?: boolean;
  className?: string;
};

/** A picture that fills its box. The box needs `position: relative` and a size. */
export function Photo({ src, alt = "", sizes = "(max-width: 900px) 100vw, 50vw", priority = false, className }: Props) {
  return <Image loader={loader} src={src} alt={alt} fill sizes={sizes} priority={priority} className={className} />;
}
