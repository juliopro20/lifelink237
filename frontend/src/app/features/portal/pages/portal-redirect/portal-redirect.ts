import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../../core/auth/auth.service';
import { roleHomeRoute } from '../../../../core/auth/auth.guard';

@Component({
  selector: 'app-portal-redirect',
  template: '',
})
export class PortalRedirect {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  constructor() {
    void this.redirect();
  }

  private async redirect(): Promise<void> {
    await this.auth.ensureLoaded();
    const user = this.auth.user();
    const target = roleHomeRoute(user?.groups ?? [], user?.role ?? '');
    await this.router.navigateByUrl(target, { replaceUrl: true });
  }
}
