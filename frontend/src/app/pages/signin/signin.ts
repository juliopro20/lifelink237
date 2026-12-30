import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { extractApiError } from '../../core/api/api-error.util';
import { AuthService } from '../../core/auth/auth.service';
import { roleHomeRoute } from '../../core/auth/auth.guard';

type ExpectedRole = 'HOSPITAL' | 'CLINIC' | 'COURIER' | 'DONOR' | 'ADMIN';

@Component({
  imports: [RouterLink],
  selector: 'app-signin',
  templateUrl: './signin.html',
  styleUrl: './signin.css',
})
export class Signin {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly email = signal('');
  readonly password = signal('');
  readonly remember = signal(false);
  readonly role = signal<ExpectedRole>('HOSPITAL');
  readonly pending = signal(false);
  readonly error = signal<string | null>(null);

  setRole(role: ExpectedRole): void {
    this.role.set(role);
  }

  async submit(event: Event): Promise<void> {
    event.preventDefault();
    this.error.set(null);
    this.pending.set(true);
    try {
      const user = await this.auth.login(this.email().trim(), this.password(), this.remember());
      const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
      const fallback = roleHomeRoute(user.groups ?? [], user.role);
      const safeReturnUrl = returnUrl && returnUrl.startsWith('/') && !returnUrl.startsWith('//') ? returnUrl : fallback;
      await this.router.navigateByUrl(safeReturnUrl);
    } catch (err) {
      this.error.set(extractApiError(err));
    } finally {
      this.pending.set(false);
    }
  }
}
