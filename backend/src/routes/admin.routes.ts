import { Router } from 'express';
import { adminController } from '../modules/admin/admin.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { requireRoles } from '../middleware/rbac.middleware';

const router = Router();

router.use(requireAuth, requireRoles('ADMIN'));

router.post('/facilities/credentials', adminController.createFacilityCredentials);
router.post('/facilities/:username/reset-password', adminController.resetFacilityPassword);
router.patch('/facilities/:username/status', adminController.updateFacilityStatus);
router.post('/users/:username/role', adminController.updateUserRole);

export default router;