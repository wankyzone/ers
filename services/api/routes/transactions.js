import express from 'express';
import { authenticate } from '../modules/protect/authenticate.js';

const router = express.Router();

router.get('/', authenticate, async (req, res) => {
  try {
    return res.status(501).json({
      success: false,
      code: 'TRANSACTIONS_NOT_AVAILABLE',
      message: 'Transaction listing is not available on this route.',
    });
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch transactions' });
  }
});

export default router;