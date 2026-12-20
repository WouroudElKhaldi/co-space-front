import Image from "next/image";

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
  return <Image src={src} alt={alt} fill sizes={sizes} priority={priority} className={className} />;
}
