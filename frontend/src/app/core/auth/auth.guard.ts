import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

export function roleHomeRoute(groups: string[], role = ''): string {
  if (groups.includes('PHLEBOTOMIST')) return '/lab/blood-intake';
  if (groups.includes('LAB_TECH')) return '/lab/tti-screening';
  if (
    groups.includes('HOSPITAL_STAFF') ||
    groups.includes('HOSPITAL') ||
    groups.includes('ADMIN') ||
    role === 'HOSPITAL' ||
    role === 'ADMIN'
  ) {
    return '/hospital/sos-requisition';
  }
  return '/donor/book-slot';
}

export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ensureLoaded();
  if (auth.isAuthenticated()) return true;
  return router.createUrlTree(['/signin'], { queryParams: { returnUrl: state.url } });
};

export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ensureLoaded();
  if (auth.isAuthenticated()) return router.createUrlTree(['/dashboard']);
  return true;
};

export function roleGuard(...allowed: string[]): CanActivateFn {
  return async (_route, state) => {
    const auth = inject(AuthService);
    const router = inject(Router);
    await auth.ensureLoaded();
    if (!auth.isAuthenticated()) {
      return router.createUrlTree(['/signin'], { queryParams: { returnUrl: state.url } });
    }
    const groups = auth.user()?.groups ?? [];
    if (groups.includes('ADMIN') || allowed.some((r) => groups.includes(r))) return true;
    return router.createUrlTree(['/dashboard']);
  };
}
