const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MIME_SIGNATURES = {
  "image/jpeg": (buffer) =>
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff,
  "image/png": (buffer) =>
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  "image/webp": (buffer) =>
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP",
  "application/pdf": (buffer) =>
    buffer.length >= 5 && buffer.toString("ascii", 0, 5) === "%PDF-",
};

export function validateKycDocumentFiles(files) {
  const uploaded = Object.values(files ?? {}).flat();
  if (uploaded.length === 0) {
    return { success: false, message: "At least one document is required." };
  }

  for (const file of uploaded) {
    if (file.size > MAX_FILE_SIZE) {
      return { success: false, message: "Each document must be 5 MB or smaller." };
    }

    const signatureCheck = MIME_SIGNATURES[file.mimetype];
    if (!signatureCheck || !signatureCheck(file.buffer)) {
      return {
        success: false,
        message: "Document content does not match an allowed file type.",
      };
    }
  }

  return { success: true };
}
