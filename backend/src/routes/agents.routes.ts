import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { mapUserRole, requireRoles } from '../middleware/roles.middleware';
import { agentsController } from '../modules/agents/agents.controller';

const router = Router();

router.post('/agents/sos-triage', requireAuth, mapUserRole, requireRoles('HOSPITAL_STAFF', 'HOSPITAL', 'LAB_TECH', 'ADMIN'), agentsController.triageSos);
router.post('/agents/sos-triage/:id/approve', requireAuth, mapUserRole, requireRoles('HOSPITAL_STAFF', 'ADMIN'), agentsController.approve);

export default router;
