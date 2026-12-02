import express from "express";
import supabase from "../supabase.js";
import { submitKyc } from "../services/kycService.js";
import { getRunnerApplicationStatus } from "../services/runnerApplicationStatus.js";
import { authenticate, authorize } from "../modules/protect/index.js";

const router = express.Router();

router.get(
  "/status",
  authenticate,
  authorize("client", "runner"),
  async (req, res) => {
    try {
      const status = await getRunnerApplicationStatus(
        supabase,
        req.user.id,
        req.user.capabilities
      );
      return res.json(status);
    } catch (error) {
      console.error("Runner application status error:", error);
      return res.status(500).json({
        success: false,
        message: "Unable to load runner application status.",
      });
    }
  }
);

/**
 * POST /api/kyc/verify
 *
 * Creates or updates the authenticated user's runner application. The
 * application remains a customer account and unverified until admin approval.
 */
router.post(
  "/verify",
  authenticate,
  authorize("client", "runner"),
  async (req, res) => {
    try {
      const result = await submitKyc(req.user.id, req.body);

      if (!result.success) {
        return res.status(400).json(result);
      }

      return res.status(200).json(result);
    } catch (err) {
      console.error("KYC application error:", err);

      return res.status(500).json({
        success: false,
        message: "Unable to submit KYC application.",
      });
    }
  }
);

export default router;