"use client";

/** Product photo that falls back to the original file if the CDN copy fails
 * (e.g. a cached 404). Client component because it needs an onError handler. */
export function ProductCardImage({ src, original, alt }: { src: string; original: string; alt: string }) {
  return (
    // The whole photo is shown, never cropped; a blurred copy fills the gaps.
    <>
      <span
        aria-hidden="true"
        className="absolute inset-0 scale-110 bg-cover bg-center opacity-60 blur-xl"
        style={{ backgroundImage: `url(${src})` }}
      />
      {/* A real <img> so search engines index the photo. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={(e) => {
        const el = e.currentTarget;
        if (el.dataset.fallback) return;
        el.dataset.fallback = "1";
        el.src = original;
      }}
      className="absolute inset-0 h-full w-full object-contain"
      />
    </>
  );
}
