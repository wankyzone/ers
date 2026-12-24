import express from "express";
import multer from "multer";
import { validateKycDocumentFiles } from "../services/kycDocumentValidation.js";

const allowedMimeTypes = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
  },
  fileFilter: (req, file, cb) => {
    if (allowedMimeTypes.includes(file.mimetype)) {
      cb(null, true);
      return;
    }

    cb(
      new Error(
        `Unsupported file type. Allowed types: ${allowedMimeTypes.join(", ")}`
      ),
      false
    );
  },
});

const uploadFields = upload.fields([
  {
    name: "nin",
    maxCount: 1,
  },
  {
    name: "proofOfAddress",
    maxCount: 1,
  },
  {
    name: "selfie",
    maxCount: 1,
  },
]);

const loadAuthenticate = async (req, res, next) => {
  const { authenticate } = await import("../modules/protect/index.js");
  return authenticate(req, res, next);
};

const loadApplicantAuthorization = (...roles) => async (req, res, next) => {
  const { authorize } = await import("../modules/protect/index.js");
  return authorize(...roles)(req, res, next);
};

const loadDocumentUploader = async (...args) => {
  const { uploadRunnerDocuments } = await import("../services/storageService.js");
  return uploadRunnerDocuments(...args);
};

export function createStorageRouter({
  authenticateMiddleware = loadAuthenticate,
  authorizeMiddleware = loadApplicantAuthorization,
  uploadDocuments = loadDocumentUploader,
} = {}) {
  const router = express.Router();

  router.post(
    "/upload",
    authenticateMiddleware,
    authorizeMiddleware("client", "runner"),
    (req, res, next) => {
      uploadFields(req, res, (err) => {
        if (err) {
          return res.status(400).json({
            success: false,
            message: err.message,
          });
        }

        next();
      });
    },
    async (req, res) => {
      try {
        const validation = validateKycDocumentFiles(req.files);
        if (!validation.success) {
          return res.status(400).json(validation);
        }

        const result = await uploadDocuments(req.user.id, req.files);
        return res.status(result.success ? 200 : 400).json(result);
      } catch (error) {
        console.error("KYC document upload failed:", error);

        return res.status(500).json({
          success: false,
          message: "Unable to upload KYC documents.",
        });
      }
    }
  );

  return router;
}

export default createStorageRouter();