import { mapConcurrent, sharedUploadBytes } from "@rakazo/core";
import { useEffect, useRef } from "react";
import { prepareImage } from "./prepare-image";

export type PendingAttachmentPreview = {
  previewUrl?: string;
};

export function isFileDrag(dataTransfer: Pick<DataTransfer, "types" | "items"> | null): boolean {
  if (!dataTransfer) return false;
  return (
    Array.from(dataTransfer.types).includes("Files") ||
    Array.from(dataTransfer.items).some((item) => item.kind === "file")
  );
}

export function isFilePaste(
  clipboardData: Pick<DataTransfer, "files" | "items"> | null | undefined,
): boolean {
  if (!clipboardData) return false;
  // Require a non-empty FileList. Some browsers advertise file-kind items with
  // an empty files list; those must not intercept native text paste.
  return (clipboardData.files?.length ?? 0) > 0;
}

export function revokePendingAttachmentPreviews(
  attachments: readonly PendingAttachmentPreview[],
): void {
  for (const attachment of attachments) {
    if (attachment.previewUrl) URL.revokeObjectURL(attachment.previewUrl);
  }
}

/** Release the latest previews when the shell leaves, including space remounts. */
export function usePendingAttachmentPreviewCleanup(
  attachments: readonly PendingAttachmentPreview[],
): void {
  const latest = useRef(attachments);
  latest.current = attachments;
  useEffect(() => () => revokePendingAttachmentPreviews(latest.current), []);
}

/**
 * Uploads the attachments not yet in `uploaded`, recording each as it lands, and resolves to
 * every artifact id in attachment order.
 */
export async function uploadPendingAttachments<T extends { file: File }>(
  attachments: readonly T[],
  uploaded: WeakMap<File, string>,
  upload: (
    file: File,
    pending: T,
    index: number,
    sharedBytes: number | undefined,
  ) => Promise<{ id: string }>,
): Promise<string[]> {
  // Images shrink first: what is left to send decides whether the uploads can go together.
  const files = await Promise.all(
    attachments.map((pending) => (uploaded.has(pending.file) ? null : prepareImage(pending.file))),
  );
  const sharedBytes = sharedUploadBytes(files.map((file) => file?.size ?? 0));
  return mapConcurrent(
    attachments,
    sharedBytes === undefined ? 1 : attachments.length,
    async (pending, index) => {
      const existing = uploaded.get(pending.file);
      if (existing) return existing;
      const artifact = await upload(files[index]!, pending, index, sharedBytes);
      uploaded.set(pending.file, artifact.id);
      return artifact.id;
    },
  );
}
