"use client";

import { useEffect, useState, type ReactNode } from "react";

export interface ReturnDetailsData {
  reason: string;
  photos?: string[];
  created_at: string;
}

/** One return request: what, why, when and the customer's photos. */
export function ReturnDetails({
  request,
  itemName,
  statusLabel,
  loadPhotos,
  children,
}: {
  request: ReturnDetailsData;
  itemName?: string;
  statusLabel: string;
  /** turns the stored photo paths into viewable links */
  loadPhotos: (paths: string[]) => Promise<string[]>;
  children?: ReactNode;
}) {
  const [urls, setUrls] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const key = (request.photos ?? []).join("|");

  useEffect(() => {
    let active = true;
    setFailed(false);
    if (!key) return;
    loadPhotos(key.split("|"))
      .then((list) => active && setUrls(list))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="rounded-xl border border-border bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[15px] font-bold text-ink">{statusLabel}</p>
        <p className="text-[12px] text-muted">
          {new Date(request.created_at).toLocaleString(undefined, {
            day: "numeric",
            month: "short",
            hour: "numeric",
            minute: "2-digit",
          })}
        </p>
      </div>
      {itemName ? <p className="mt-2 text-[13px] text-muted">Item: {itemName}</p> : null}
      <p className="mt-1 whitespace-pre-wrap text-[13px] text-ink-dark">
        <span className="font-bold">Reason:</span> {request.reason}
      </p>
      {urls.length ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {urls.map((url) => (
            <a key={url} href={url} target="_blank" rel="noopener noreferrer">
              <img src={url} alt="Return photo" className="h-28 w-28 rounded-lg border border-border object-cover" />
            </a>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-[12.5px] text-muted">
          {!key ? "No photo (sent before photos were required)." : failed ? "Couldn't load the photos." : "Loading photos…"}
        </p>
      )}
      {children}
    </div>
  );
}
