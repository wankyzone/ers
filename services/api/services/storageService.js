import { uploadFile } from "./storageUpload.js";
import {
    getPendingKyc,
    updateDocumentPaths,
    getKycById,
} from "./storageQueries.js";
import { generateSignedUrl } from "./storageSignedUrl.js";

export async function uploadRunnerDocuments(userId, files) {
  const nin = files?.nin?.[0];
  const proofOfAddress = files?.proofOfAddress?.[0];
  const selfie = files?.selfie?.[0];

  if (!nin && !proofOfAddress && !selfie) {
    return {
      success: false,
      message: "At least one document is required.",
    };
  }

  // Only allow uploads to a pending KYC application
  const kyc = await getPendingKyc(userId);

  const paths = {};

  if (nin) {
    paths.nin = await uploadFile(
      userId,
      "nin",
      nin
    );
  }

  if (proofOfAddress) {
    paths.proofOfAddress = await uploadFile(
      userId,
      "proof_of_address",
      proofOfAddress
    );
  }

  if (selfie) {
    paths.selfie = await uploadFile(
      userId,
      "selfie",
      selfie
    );
  }

  await updateDocumentPaths(kyc.id, paths);

  return {
    success: true,
    message: "Documents uploaded successfully.",
  };
}

export async function getRunnerDocuments(kycId) {
  const kyc = await getKycById(kycId);
  const generateDocumentUrl = async (path) => {
    if (typeof path !== "string" || !path.trim()) return null;
    try {
      return await generateSignedUrl(path);
    } catch {
      return null;
    }
  };

  const [nin, proofOfAddress, selfie] = await Promise.all([
    generateDocumentUrl(kyc.nin_document_url),
    generateDocumentUrl(kyc.proof_of_address_url),
    generateDocumentUrl(kyc.selfie_url),
  ]);
  const availableCount = [nin, proofOfAddress, selfie].filter(Boolean).length;

  return {
    success: availableCount > 0,
    data: { nin, proofOfAddress, selfie },
    ...(availableCount === 0
      ? { message: "No supporting documents are currently accessible." }
      : {}),
  };
}