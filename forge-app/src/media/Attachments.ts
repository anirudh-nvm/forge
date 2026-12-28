/**
 * Photos, videos and voice notes in conversation: choosing them, and reading
 * them into something the mentor can look at or listen to.
 */
import * as ImagePicker from "expo-image-picker";
import { File } from "expo-file-system";
import type { MediaPart } from "../ai/types/AIResponse";

export type Attachment = {
  id: string;
  kind: "image" | "video" | "audio";
  uri: string;
  mimeType: string;
};

export const MAX_VIDEO_SECONDS = 30;
/** Base64 grows files by a third, and a request may be 20 MB in all. */
export const MAX_TOTAL_BYTES = 14 * 1024 * 1024;

export class AttachmentTooLargeError extends Error {}

const PICKER: ImagePicker.ImagePickerOptions = {
  mediaTypes: ["images", "videos"],
  quality: 0.6,
  videoMaxDuration: MAX_VIDEO_SECONDS,
  videoQuality: ImagePicker.UIImagePickerControllerQualityType.Medium,
  videoExportPreset: ImagePicker.VideoExportPreset.MediumQuality,
};

const TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  heic: "image/heic",
  heif: "image/heif",
  webp: "image/webp",
  mp4: "video/mp4",
  mov: "video/quicktime",
  "3gp": "video/3gpp",
  webm: "video/webm",
};

/** The picker doesn't always say what a file is; its name usually does. */
export function mimeTypeFor(uri: string, kind: "image" | "video", reported?: string | null): string {
  if (reported) return reported;
  const extension = uri.split(/[?#]/)[0].split(".").pop()?.toLowerCase() ?? "";
  return TYPES[extension] ?? (kind === "video" ? "video/mp4" : "image/jpeg");
}

function fromPicker(result: ImagePicker.ImagePickerResult): Attachment | null {
  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return null;
  const kind = asset.type === "video" ? "video" : "image";
  return { id: `${Date.now()}`, kind, uri: asset.uri, mimeType: mimeTypeFor(asset.uri, kind, asset.mimeType) };
}

export async function chooseFromLibrary(): Promise<Attachment | null> {
  return fromPicker(await ImagePicker.launchImageLibraryAsync(PICKER));
}

/** "denied" when the user hasn't allowed the camera. */
export async function takePhotoOrVideo(): Promise<Attachment | null | "denied"> {
  const { granted } = await ImagePicker.requestCameraPermissionsAsync();
  if (!granted) return "denied";
  return fromPicker(await ImagePicker.launchCameraAsync(PICKER));
}

export function voiceNote(uri: string): Attachment {
  return { id: `${Date.now()}`, kind: "audio", uri, mimeType: "audio/mp4" };
}

export async function readAttachments(attachments: Attachment[]): Promise<MediaPart[]> {
  const files = attachments.map((a) => ({ file: new File(a.uri), mimeType: a.mimeType }));
  if (files.reduce((sum, { file }) => sum + (file.size ?? 0), 0) > MAX_TOTAL_BYTES) {
    throw new AttachmentTooLargeError();
  }
  return Promise.all(files.map(async ({ file, mimeType }) => ({ mimeType, data: await file.base64() })));
}

/** Voice notes are only kept until they've been heard. */
export function discardVoiceNote(attachment: Attachment): void {
  if (attachment.kind !== "audio") return;
  try {
    new File(attachment.uri).delete();
  } catch {
    // It sits in the cache folder; the system clears it eventually.
  }
}
