import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { mapUserRole, requireRoles } from '../middleware/roles.middleware';
import { bloodUnitsController } from '../modules/blood-units/blood-units.controller';

const router = Router();

router.post('/blood-units/intake', requireAuth, mapUserRole, requireRoles('PHLEBOTOMIST', 'ADMIN'), bloodUnitsController.intake);
router.post('/blood-units/:unitId/tti-verify', requireAuth, mapUserRole, requireRoles('LAB_TECH', 'ADMIN'), bloodUnitsController.verifyTti);

export default router;
