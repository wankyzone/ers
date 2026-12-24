import supabase from "../supabase.js";
import { randomUUID } from "node:crypto";

const BUCKET = "runner-verification";
const FILE_EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

function buildStoragePath(userId, folder, mimeType) {
  const extension = FILE_EXTENSIONS[mimeType];
  if (!extension) throw new Error("Unsupported KYC document type.");
  return `${userId}/${folder}/${Date.now()}-${randomUUID()}.${extension}`;
}

export async function uploadFile(userId, folder, file) {
  const path = buildStoragePath(userId, folder, file.mimetype);

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, file.buffer, {
      contentType: file.mimetype,
      upsert: false,
    });

  if (error) {
    console.error("[storageUpload] Supabase upload failed.", {
      folder,
      statusCode: error.statusCode,
    });
    throw new Error("Unable to upload document at this time.");
  }

  return path;
}