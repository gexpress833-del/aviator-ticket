import "server-only";

import { createHash } from "node:crypto";

import type { ParsedImageData } from "./validation";

export type CloudinaryConfig = {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  baseUrl: string;
};

export type CloudinaryUploadResult = {
  publicId: string;
  version: number;
  format: string;
  resourceType: string;
  bytes: number;
  width: number | null;
  height: number | null;
};

export function getCloudinaryConfig(): CloudinaryConfig | null {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret) return null;
  return {
    cloudName,
    apiKey,
    apiSecret,
    baseUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}`,
  };
}

export function isCloudinaryConfigured(): boolean {
  return getCloudinaryConfig() !== null;
}

function basicAuthorization(config: CloudinaryConfig): string {
  return `Basic ${Buffer.from(`${config.apiKey}:${config.apiSecret}`).toString("base64")}`;
}

function extensionForMime(mime: ParsedImageData["mime"]): string {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  return "jpg";
}

export async function uploadAuthenticatedCloudinaryImage(
  image: ParsedImageData,
  publicId: string,
): Promise<CloudinaryUploadResult> {
  const config = getCloudinaryConfig();
  if (!config) {
    throw new Error("CLOUDINARY_NOT_CONFIGURED");
  }

  const arrayBuffer = image.bytes.buffer.slice(
    image.bytes.byteOffset,
    image.bytes.byteOffset + image.bytes.byteLength,
  ) as ArrayBuffer;
  const formData = new FormData();
  formData.append(
    "file",
    new Blob([arrayBuffer], { type: image.mime }),
    `${publicId.split("/").pop() ?? "capture"}.${extensionForMime(image.mime)}`,
  );
  formData.append("public_id", publicId);
  formData.append("type", "authenticated");

  const response = await fetch(`${config.baseUrl}/image/upload`, {
    method: "POST",
    headers: {
      Authorization: basicAuthorization(config),
    },
    body: formData,
    signal: AbortSignal.timeout(30_000),
  });

  const payload = (await response.json().catch(() => null)) as {
    public_id?: string;
    version?: number;
    format?: string;
    resource_type?: string;
    bytes?: number;
    width?: number;
    height?: number;
    error?: { message?: string };
  } | null;

  if (!response.ok || !payload?.public_id) {
    throw new Error(
      `CLOUDINARY_UPLOAD_FAILED:${response.status}:${payload?.error?.message ?? "unknown"}`,
    );
  }

  return {
    publicId: payload.public_id,
    version: Number(payload.version) || 1,
    format: payload.format || extensionForMime(image.mime),
    resourceType: payload.resource_type || "image",
    bytes: Number(payload.bytes) || image.bytes.byteLength,
    width: Number(payload.width) || null,
    height: Number(payload.height) || null,
  };
}

export async function destroyAuthenticatedCloudinaryImage(
  publicId: string,
  resourceType = "image",
): Promise<boolean> {
  const config = getCloudinaryConfig();
  if (!config) return false;

  try {
    const formData = new FormData();
    formData.append("public_id", publicId);
    formData.append("type", "authenticated");
    formData.append("invalidate", "true");
    const safeResourceType = /^[a-z]+$/.test(resourceType)
      ? resourceType
      : "image";
    const response = await fetch(
      `${config.baseUrl}/${safeResourceType}/destroy`,
      {
        method: "POST",
        headers: {
          Authorization: basicAuthorization(config),
        },
        body: formData,
        signal: AbortSignal.timeout(15_000),
      },
    );
    return response.ok;
  } catch (error) {
    console.error(
      "[cloudinary] Destroy failed",
      error instanceof Error ? error.name : "unknown-error",
    );
    return false;
  }
}

/**
 * Génère une URL de livraison signée pour un asset Cloudinary `authenticated`.
 * Le chemin signé reprend exactement les composants qui suivent /s--SIG--/.
 */
export function buildSignedCloudinaryUrl(input: {
  publicId: string;
  version: number | null | undefined;
  format: string;
  transformation?: string;
}): string | null {
  const config = getCloudinaryConfig();
  if (!config) return null;

  const version = Math.max(1, Number(input.version) || 1);
  const format = (input.format || "jpg").replace(/[^a-z0-9]/gi, "") || "jpg";
  const path = [
    input.transformation?.trim() || null,
    `v${version}`,
    `${input.publicId}.${format}`,
  ]
    .filter(Boolean)
    .join("/");
  const signature = createHash("sha1")
    .update(path + config.apiSecret)
    .digest("base64url")
    .slice(0, 8);
  return `https://res.cloudinary.com/${encodeURIComponent(config.cloudName)}/image/authenticated/s--${signature}--/${path}`;
}

export async function fetchCloudinaryAsset(url: string): Promise<Response> {
  return fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
}
