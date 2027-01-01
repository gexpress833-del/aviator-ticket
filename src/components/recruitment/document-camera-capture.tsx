"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, RefreshCw, ShieldAlert, VideoOff } from "lucide-react";

import {
  DOCUMENT_HELPERS,
  DOCUMENT_LABELS,
  MAX_DOCUMENT_BYTES,
  type DocumentType,
} from "@/lib/recruitment/constants";

export type CapturedDocument = {
  dataUrl: string;
  capturedAt: string;
  bytes: number;
  width: number;
  height: number;
};

type CameraStatus =
  | "idle"
  | "requesting"
  | "live"
  | "denied"
  | "missing"
  | "unsupported"
  | "error";

type DocumentCameraCaptureProps = {
  documentType: DocumentType;
  value: CapturedDocument | null;
  onChange: (value: CapturedDocument | null) => void;
  disabled?: boolean;
};

const CAMERA_ERROR_MESSAGES: Record<CameraStatus, string> = {
  idle: "",
  requesting: "",
  live: "",
  denied:
    "Accès à la caméra refusé. Autorise la caméra dans les réglages de ton navigateur puis réessaie.",
  missing:
    "Aucune caméra détectée sur cet appareil. La capture directe par caméra est obligatoire pour déposer une candidature.",
  unsupported:
    "Ton navigateur ne permet pas la capture caméra directe. Ouvre cette page dans un navigateur récent (Chrome, Safari ou Firefox) sur un appareil équipé d’une caméra.",
  error:
    "La caméra n’a pas pu démarrer. Ferme les autres applications qui l’utilisent puis réessaie.",
};

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIndex = dataUrl.indexOf(",");
  const base64 = commaIndex >= 0 ? dataUrl.slice(commaIndex + 1) : dataUrl;
  return Math.floor((base64.length * 3) / 4);
}

export function DocumentCameraCapture({
  documentType,
  value,
  onChange,
  disabled = false,
}: DocumentCameraCaptureProps) {
  const [status, setStatus] = useState<CameraStatus>("idle");
  const [videoReady, setVideoReady] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const label = DOCUMENT_LABELS[documentType];
  const helper = DOCUMENT_HELPERS[documentType];
  const isPassport = documentType === "passport_photo";
  const preferredFacing = isPassport ? "user" : "environment";

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setVideoReady(false);
  }, []);

  useEffect(() => stopStream, [stopStream]);

  useEffect(() => {
    if (status !== "live") return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream) return;
    video.srcObject = stream;
    const playPromise = video.play();
    if (playPromise) {
      playPromise.catch(() => {
        setStatus("error");
        stopStream();
      });
    }
  }, [status, stopStream]);

  async function startCamera() {
    if (disabled) return;
    setCaptureError(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setStatus("unsupported");
      return;
    }
    stopStream();
    setStatus("requesting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: preferredFacing },
          width: { ideal: 1600 },
          height: { ideal: 1200 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setStatus("live");
    } catch (error) {
      stopStream();
      const name = error instanceof DOMException ? error.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") {
        setStatus("denied");
      } else if (name === "NotFoundError" || name === "OverconstrainedError") {
        setStatus("missing");
      } else if (name === "NotReadableError" || name === "AbortError") {
        setStatus("error");
      } else {
        setStatus("unsupported");
      }
    }
  }

  function captureFrame() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setCaptureError("La caméra n’est pas encore prête. Attends une seconde puis réessaie.");
      return;
    }
    setCaptureError(null);

    const maxSide = 1600;
    const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      setCaptureError("La capture a échoué sur cet appareil. Réessaie.");
      return;
    }
    context.drawImage(video, 0, 0, width, height);

    let quality = 0.86;
    let dataUrl = canvas.toDataURL("image/jpeg", quality);
    let bytes = estimateDataUrlBytes(dataUrl);
    const targetBytes = Math.floor(MAX_DOCUMENT_BYTES * 0.65);
    while (bytes > targetBytes && quality > 0.46) {
      quality = Math.round((quality - 0.08) * 100) / 100;
      dataUrl = canvas.toDataURL("image/jpeg", quality);
      bytes = estimateDataUrlBytes(dataUrl);
    }

    if (bytes > MAX_DOCUMENT_BYTES) {
      setCaptureError(
        "La photo compressée reste trop lourde. Rapproche-toi ou améliore l’éclairage puis reprends la photo.",
      );
      return;
    }

    onChange({
      dataUrl,
      capturedAt: new Date().toISOString(),
      bytes,
      width,
      height,
    });
    stopStream();
    setStatus("idle");
  }

  function retake() {
    onChange(null);
    setCaptureError(null);
    void startCamera();
  }

  const errorMessage = captureError ?? CAMERA_ERROR_MESSAGES[status];

  return (
    <div
      data-field={`documents.${documentType}`}
      id={`documents-${documentType}`}
      className={`rounded-2xl border p-4 transition sm:p-5 ${
        value
          ? "border-emerald-200 bg-emerald-50/60"
          : "border-zinc-200 bg-white"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-sm font-bold text-zinc-950">
            {value ? (
              <CheckCircle2 aria-hidden="true" className="size-4 shrink-0 text-emerald-700" />
            ) : (
              <Camera aria-hidden="true" className="size-4 shrink-0 text-amber-700" />
            )}
            {label}
          </h3>
          <p className="mt-1 max-w-xl text-xs leading-5 text-zinc-600">{helper}</p>
        </div>
        {value ? (
          <span className="inline-flex shrink-0 items-center rounded-full border border-emerald-200 bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
            Capture prête
          </span>
        ) : (
          <span className="inline-flex shrink-0 items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900">
            Capture obligatoire
          </span>
        )}
      </div>

      {value ? (
        <div className="mt-4 space-y-3">
          {/* La capture est une image locale de l'appareil, jamais un fichier importé. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={value.dataUrl}
            alt={`Aperçu — ${label}`}
            className="max-h-72 w-full rounded-xl border border-emerald-200 bg-zinc-950 object-contain"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-zinc-600">
              Photo prise le{" "}
              {new Date(value.capturedAt).toLocaleString("fr-FR", {
                dateStyle: "medium",
                timeStyle: "short",
              })}
              {" · "}
              {(value.bytes / 1024).toFixed(0)} Ko
            </p>
            <button
              type="button"
              onClick={retake}
              disabled={disabled}
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 text-sm font-semibold text-zinc-800 transition hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              Reprendre la photo
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="relative flex min-h-56 items-center justify-center overflow-hidden rounded-xl border border-dashed border-zinc-300 bg-zinc-950">
            <video
              ref={videoRef}
              muted
              playsInline
              aria-label={`Aperçu caméra — ${label}`}
              onLoadedMetadata={() => setVideoReady(true)}
              className={`h-72 w-full object-contain ${status === "live" ? "block" : "hidden"}`}
            />
            {status !== "live" ? (
              <div className="flex flex-col items-center gap-3 px-4 py-10 text-center text-zinc-300">
                {status === "requesting" ? (
                  <>
                    <Camera aria-hidden="true" className="size-8 animate-pulse" />
                    <p className="text-sm">Demande d’accès à la caméra…</p>
                  </>
                ) : status === "denied" ||
                  status === "missing" ||
                  status === "unsupported" ||
                  status === "error" ? (
                  <>
                    <VideoOff aria-hidden="true" className="size-8 text-rose-300" />
                    <p className="max-w-md text-sm leading-6 text-rose-100">{errorMessage}</p>
                  </>
                ) : (
                  <>
                    <Camera aria-hidden="true" className="size-8 text-amber-300" />
                    <p className="max-w-sm text-sm leading-6 text-zinc-300">
                      Active la caméra de cet appareil pour prendre la photo directement.
                      L’import depuis la galerie ou les fichiers n’est pas autorisé.
                    </p>
                  </>
                )}
              </div>
            ) : null}
          </div>

          {status === "live" && errorMessage ? (
            <p role="alert" className="flex items-start gap-2 text-xs leading-5 text-rose-700">
              <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              {errorMessage}
            </p>
          ) : null}
          {status !== "live" && status !== "requesting" && errorMessage && status !== "denied" && status !== "missing" && status !== "unsupported" && status !== "error" ? (
            <p role="alert" className="flex items-start gap-2 text-xs leading-5 text-rose-700">
              <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              {errorMessage}
            </p>
          ) : null}

          <div className="flex flex-wrap gap-2">
            {status === "live" ? (
              <>
                <button
                  type="button"
                  onClick={captureFrame}
                  disabled={disabled || !videoReady}
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-zinc-950 px-4 text-sm font-semibold text-white transition hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Camera aria-hidden="true" className="size-4" />
                  Capturer la photo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopStream();
                    setStatus("idle");
                  }}
                  disabled={disabled}
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Annuler
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void startCamera()}
                disabled={disabled || status === "requesting"}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-zinc-950 bg-white px-4 text-sm font-semibold text-zinc-950 transition hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Camera aria-hidden="true" className="size-4" />
                {status === "idle" ? "Activer la caméra" : "Réessayer"}
              </button>
            )}
          </div>
          <p className="text-[11px] leading-5 text-zinc-500">
            Capture directe uniquement — aucun fichier ne peut être importé. La photo est
            compressée sur ton appareil avant l’envoi.
          </p>
        </div>
      )}
    </div>
  );
}
