import express from "express";
import {
  authenticate,
  authorizeAdmin,
  requireAdminAal2,
} from "../modules/protect/index.js";
import {
  getPendingKycs,
  approveKyc,
  rejectKyc,
} from "../services/kycService.js";
import { getRunnerDocuments } from "../services/storageService.js";

const router = express.Router();

/**
 * GET /admin/kyc
 * Fetch all pending KYC submissions
 */
router.get(
  "/",
  authenticate,
  authorizeAdmin(),
  requireAdminAal2(),
  async (req, res) => {
    try {
      const result = await getPendingKycs();

      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      console.error("Unable to load pending KYC submissions.");

      res.status(500).json({
        success: false,
        message: error.message,
      });
    }
  },
);

/**
 * GET /admin/kyc/:id/documents
 */
router.get(
  "/:id/documents",
  authenticate,
  authorizeAdmin(),
  requireAdminAal2(),
  async (req, res) => {
    try {
      const result = await getRunnerDocuments(req.params.id);

      res.status(200).json(result);
    } catch (error) {
      console.error("Unable to load or validate KYC documents.");

      res.status(500).json({
        success: false,
        message: error.message,
      });
    }
  },
);

/**
 * POST /admin/kyc/:id/approve
 */
router.post(
  "/:id/approve",
  authenticate,
  authorizeAdmin(),
  requireAdminAal2(),
  async (req, res) => {
    try {
      const result = await approveKyc(req.params.id);

      res.status(200).json(result);
    } catch (error) {
      console.error("Unable to approve KYC submission.");

      res.status(error.status || 500).json({
        success: false,
        message: error.message,
      });
    }
  },
);

/**
 * POST /admin/kyc/:id/reject
 */
router.post(
  "/:id/reject",
  authenticate,
  authorizeAdmin(),
  requireAdminAal2(),
  async (req, res) => {
    try {
      const { reason } = req.body;

      if (!reason) {
        return res.status(400).json({
          success: false,
          message: "Rejection reason is required.",
        });
      }

      const result = await rejectKyc(req.params.id, reason);
      if (!result.success) {
        return res.status(400).json(result);
      }

      res.status(200).json(result);
    } catch (error) {
      console.error("Unable to reject KYC submission.");

      res.status(500).json({
        success: false,
        message: error.message,
      });
    }
  },
);

export default router;
