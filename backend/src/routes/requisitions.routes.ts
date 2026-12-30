import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { mapUserRole, requireRoles } from '../middleware/roles.middleware';
import { requisitionsController } from '../modules/requisitions/requisitions.controller';

const router = Router();

router.post('/requisitions', requireAuth, mapUserRole, requireRoles('HOSPITAL_STAFF', 'HOSPITAL', 'ADMIN'), requisitionsController.create);

export default router;
