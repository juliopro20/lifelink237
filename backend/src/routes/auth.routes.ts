import { Router } from 'express';
import { authController } from '../modules/auth/auth.controller';
import { requireAuth } from '../middleware/auth.middleware';

const router = Router();

router.post('/donor/register/step1', authController.registerStep1);
router.post('/donor/register/confirm', authController.confirmRegistration);
router.post('/donor/register/step2-validate', requireAuth, authController.validateStep2);

router.post('/login', authController.login);
router.post('/refresh', authController.refresh);
router.get('/me', requireAuth, authController.me);

export default router;