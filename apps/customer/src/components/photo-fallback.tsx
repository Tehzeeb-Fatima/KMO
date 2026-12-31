"use client";

import { useEffect, useState, type ReactNode } from "react";
import { cdnImage } from "@kmo/shared/lib";

const CDN_PREFIX = "https://ik.imagekit.io/t2ijfneyb/";
const MEDIA_PREFIX = "https://media.karachimartonline.com/";

/** The stored file behind a CDN photo address, or null for any other address. */
function originalOf(src: string): string | null {
  if (!src.startsWith(CDN_PREFIX)) return null;
  return MEDIA_PREFIX + src.slice(CDN_PREFIX.length).replace(/[?&]tr=[^&]*/, "");
}

/** When the photo service can't deliver a photo (it gets refused by our media
 *  server for a while under load), every <img> on the site shows the stored
 *  file instead of a broken picture. */
export function PhotoFallback() {
  useEffect(() => {
    const swap = (img: HTMLImageElement) => {
      const original = originalOf(img.src);
      if (!original) return;
      img.removeAttribute("srcset");
      img.src = original;
    };
    const onError = (e: Event) => {
      if (e.target instanceof HTMLImageElement) swap(e.target);
    };
    document.addEventListener("error", onError, true); // image errors don't bubble
    // photos that already failed before this ran
    for (const img of Array.from(document.images)) if (img.complete && !img.naturalWidth) swap(img);
    return () => document.removeEventListener("error", onError, true);
  }, []);
  return null;
}

/** A box with a store's logo or banner as its background, with the same fallback. */
export function PhotoBox({
  url,
  width,
  placeholder,
  className,
  children,
}: {
  url: string | null | undefined;
  width: number;
  /** shown when there is no photo at all */
  placeholder?: string;
  className?: string;
  children?: ReactNode;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!url) return;
    const probe = new Image();
    probe.onerror = () => setFailedUrl(url);
    probe.src = cdnImage(url, width);
    return () => {
      probe.onerror = null;
    };
  }, [url, width]);
  const src = url ? (failedUrl === url ? url : cdnImage(url, width)) : placeholder;
  return (
    <span
      className={`bg-cover bg-center ${className ?? ""}`}
      style={src ? { backgroundImage: `url("${src}")` } : undefined}
    >
      {children}
    </span>
  );
}
