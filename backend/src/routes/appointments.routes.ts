import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { mapUserRole, requireRoles } from '../middleware/roles.middleware';
import { appointmentsController } from '../modules/appointments/appointments.controller';

const router = Router();

router.get('/facilities/slots', requireAuth, mapUserRole, appointmentsController.listSlots);
router.post('/appointments', requireAuth, mapUserRole, requireRoles('DONOR', 'ADMIN'), appointmentsController.book);

export default router;
