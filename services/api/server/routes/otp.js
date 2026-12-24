import express from 'express';
import { authenticate } from '../../modules/protect/authenticate.js';

const router = express.Router();

router.post('/verify', authenticate, async (_req, res) => {
  return res.status(501).json({
    success: false,
    code: 'OTP_NOT_AVAILABLE',
    message: 'OTP verification is not available.',
  });
});

export default router;
