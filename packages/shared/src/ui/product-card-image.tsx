"use client";

import { useEffect, useRef, useState } from "react";

/** Photos up to this far from square fill the box (a little is trimmed off the
 *  edges); very tall or wide ones are shown whole on white. */
const FILLS = { min: 0.66, max: 1.5 };

/** Product photo that falls back to the original file if the CDN copy fails
 * (e.g. a cached 404). Client component because it needs load handlers. */
export function ProductCardImage({
  src,
  original,
  alt,
  contain = false,
}: {
  src: string;
  original: string;
  alt: string;
  /** always show the whole photo, for boxes that are much wider than tall */
  contain?: boolean;
}) {
  const ref = useRef<HTMLImageElement>(null);
  const [whole, setWhole] = useState(false);

  function fit(img: HTMLImageElement) {
    if (!img.naturalHeight) return;
    const ratio = img.naturalWidth / img.naturalHeight;
    setWhole(ratio < FILLS.min || ratio > FILLS.max);
  }
  // the photo can finish loading before React attaches onLoad
  useEffect(() => {
    if (ref.current?.complete) fit(ref.current);
  }, [src]);

  return (
    // A real <img> so search engines index the photo.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={ref}
      src={src}
      alt={alt}
      loading="lazy"
      onLoad={(e) => fit(e.currentTarget)}
      onError={(e) => {
        const el = e.currentTarget;
        if (el.dataset.fallback) return;
        el.dataset.fallback = "1";
        el.src = original;
      }}
      className={`absolute inset-0 h-full w-full bg-white ${contain || whole ? "object-contain" : "object-cover object-[50%_30%]"}`}
    />
  );
}
