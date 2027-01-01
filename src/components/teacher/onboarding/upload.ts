import type { DocSummary, DocType } from "@/lib/teacher-onboarding";

/**
 * Phone photos are often 4-8 MB. Shrink them on the device before upload (long side 2000 px,
 * JPEG 82%) so uploads work on slow networks and stay under the 5 MB limit. PDFs and small
 * images are sent as they are.
 */
export async function compressImage(file: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 900_000) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

export type UploadResult = { ok: true; document: DocSummary } | { ok: false; error: string };

/** Uploads with progress (fetch cannot report upload progress). */
export function uploadDocument(
  type: DocType,
  file: Blob,
  fileName: string,
  extra: Record<string, string>,
  onProgress: (fraction: number) => void,
): Promise<UploadResult> {
  return new Promise((resolve) => {
    const body = new FormData();
    body.set("file", file, fileName);
    body.set("type", type);
    for (const [k, v] of Object.entries(extra)) body.set(k, v);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/teacher/documents");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText) as { ok?: boolean; error?: string; document?: DocSummary };
        resolve(
          xhr.status < 300 && data.ok && data.document
            ? { ok: true, document: data.document }
            : { ok: false, error: data.error ?? "generic" },
        );
      } catch {
        resolve({ ok: false, error: "generic" });
      }
    };
    xhr.onerror = () => resolve({ ok: false, error: "network" });
    xhr.send(body);
  });
}

export async function deleteDocument(id: string): Promise<boolean> {
  const res = await fetch(`/api/teacher/documents?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "same-origin",
  }).catch(() => null);
  return Boolean(res?.ok);
}
