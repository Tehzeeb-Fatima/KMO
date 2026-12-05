"use client";

import { useEffect, useRef, useState } from "react";

const MAX_SIDE = 1280;

/** Live camera with a shutter button. There is deliberately no file picker, so
 *  photos can't be chosen from the gallery. */
export function CameraCapture({ onCapture, onClose }: { onCapture: (photo: Blob) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let closed = false;
    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 } },
          audio: false,
        });
        if (closed) return stream.getTracks().forEach((track) => track.stop());
        if (videoRef.current) videoRef.current.srcObject = stream;
      } catch {
        setError(
          "We couldn't open the camera. Allow camera access for this site. If you opened it inside Facebook or Instagram, open it in Chrome or Safari.",
        );
      }
    }
    void start();
    return () => {
      closed = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  function takePhoto() {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    const scale = Math.min(1, MAX_SIDE / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => blob && onCapture(blob), "image/jpeg", 0.8);
  }

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-black" role="dialog" aria-modal="true">
      <div className="flex min-h-0 flex-1 items-center justify-center">
        {error ? (
          <p className="max-w-[360px] px-6 text-center text-[15px] text-white">{error}</p>
        ) : (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            onLoadedMetadata={() => setReady(true)}
            className="h-full w-full object-contain"
          />
        )}
      </div>
      <div className="grid grid-cols-3 items-center px-6 py-5">
        <button type="button" onClick={onClose} className="justify-self-start text-[15px] font-bold text-white">
          Close
        </button>
        <button
          type="button"
          onClick={takePhoto}
          disabled={!ready || !!error}
          aria-label="Take photo"
          className="h-16 w-16 justify-self-center rounded-full border-4 border-white/50 bg-white disabled:opacity-40"
        />
      </div>
    </div>
  );
}
