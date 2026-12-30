import { Routes } from '@angular/router';
import { authGuard, roleGuard } from '../../core/auth/auth.guard';
import { PortalRedirect } from './pages/portal-redirect/portal-redirect';
import { BookDonationSlot } from './pages/book-donation-slot/book-donation-slot';
import { BloodIntake } from './pages/blood-intake/blood-intake';
import { TtiScreening } from './pages/tti-screening/tti-screening';
import { SosRequisition } from './pages/sos-requisition/sos-requisition';
import { SosTriage } from './pages/sos-triage/sos-triage';

export const PORTAL_ROUTES: Routes = [
  { path: 'dashboard', canActivate: [authGuard], component: PortalRedirect },
  { path: 'donor/book-slot', canActivate: [authGuard], component: BookDonationSlot },
  { path: 'lab/blood-intake', canActivate: [roleGuard('PHLEBOTOMIST')], component: BloodIntake },
  { path: 'lab/tti-screening', canActivate: [roleGuard('LAB_TECH')], component: TtiScreening },
  { path: 'hospital/sos-requisition', canActivate: [roleGuard('HOSPITAL_STAFF', 'HOSPITAL')], component: SosRequisition },
  { path: 'hospital/sos-triage', canActivate: [roleGuard('HOSPITAL_STAFF', 'HOSPITAL', 'LAB_TECH')], component: SosTriage },
];
