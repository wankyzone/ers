import express from 'express';

import { authenticate, authorizeAdmin, requireAdminAal2 } from '../modules/protect/index.js';
import {
  getAdminProfile,
  updateAdminProfile,
} from '../controllers/settingsController.js';

const router = express.Router();

router.get('/profile', authenticate, authorizeAdmin(), requireAdminAal2(), getAdminProfile);
router.patch('/profile', authenticate, authorizeAdmin(), requireAdminAal2(), updateAdminProfile);

export default router;
