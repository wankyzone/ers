import express from 'express';
import { authenticate } from '../modules/protect/authenticate.js';

const router = express.Router();

router.get('/', authenticate, async (_req, res) => {
  return res.json([]);
});

router.post('/', authenticate, async (_req, res) => {
  return res.status(501).json({
    success: false,
    code: 'BANK_ACCOUNT_NOT_AVAILABLE',
    message: 'Bank account management is not available.',
  });
});

router.patch('/:id/default', authenticate, async (_req, res) => {
  return res.status(501).json({
    success: false,
    code: 'BANK_ACCOUNT_NOT_AVAILABLE',
    message: 'Bank account management is not available.',
  });
});

router.delete('/:id', authenticate, async (_req, res) => {
  return res.status(501).json({
    success: false,
    code: 'BANK_ACCOUNT_NOT_AVAILABLE',
    message: 'Bank account management is not available.',
  });
});

export default router;
