import { Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { AuthService } from '../../../../core/auth/auth.service';
import { SosSocketService } from '../../../../core/api/sos-socket.service';
import { WorkspaceSessionService } from '../../services/workspace-session.service';
import { Toast } from '../toast/toast';

export type PortalKind = 'donor' | 'lab' | 'hospital';
export type BadgeTone = 'mint' | 'red';

interface NavItem {
  label: string;
  icon: string;
  route?: string;
  isNew?: boolean;
}

@Component({
  imports: [RouterLink, RouterLinkActive, LucideDynamicIcon, Toast],
  selector: 'app-portal-shell',
  templateUrl: './portal-shell.html',
})
export class PortalShell {
  protected readonly auth = inject(AuthService);
  protected readonly sos = inject(SosSocketService);
  private readonly router = inject(Router);
  private readonly session = inject(WorkspaceSessionService);

  readonly portal = input.required<PortalKind>();
  readonly title = input.required<string>();
  readonly badge = input.required<string>();
  readonly badgeTone = input<BadgeTone>('mint');
  readonly extraBadge = input<string | null>(null);
  readonly meta = input<string>('');
  readonly metaTone = input<'default' | 'teal'>('default');

  readonly brandIcon = computed(() => {
    switch (this.portal()) {
      case 'lab':
        return 'microscope';
      case 'hospital':
        return 'square-plus';
      default:
        return 'droplet';
    }
  });

  readonly brandSubtitle = computed(() => {
    const groups = this.auth.user()?.groups ?? [];
    switch (this.portal()) {
      case 'lab':
        if (!groups.includes('ADMIN')) {
          if (groups.includes('PHLEBOTOMIST')) return 'Phlebotomy Collection';
          if (groups.includes('LAB_TECH')) return 'Lab & TTI Screening';
        }
        return 'Blood Bank & Lab';
      case 'hospital':
        return 'Hospital Transfusion';
      default:
        return 'Donor Portal';
    }
  });

  readonly user = computed(() => {
    const account = this.auth.user();
    if (!account) return { name: 'Not signed in', detail: 'Sign in required', initials: '?' };
    const label = account.email?.split('@')[0] ?? account.sub.slice(0, 8);
    const initials = label
      .split(/[._\-\s]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join('');
    const groups = account.groups ?? [];
    const roleLabel =
      ['PHLEBOTOMIST', 'LAB_TECH', 'HOSPITAL_STAFF', 'ADMIN', 'HOSPITAL', 'DONOR'].find((g) =>
        groups.includes(g),
      ) ?? account.role;
    return {
      name: account.email ?? label,
      detail: `${roleLabel} · ${account.sub.slice(0, 8)}`,
      initials: initials || 'LL',
    };
  });

  readonly activeLinkClass = computed(() =>
    this.portal() === 'lab'
      ? 'bg-mint text-teal font-semibold'
      : 'bg-maroon-soft text-maroon-dark font-semibold',
  );

  readonly navItems = computed<NavItem[]>(() => {
    const groups = this.auth.user()?.groups ?? [];
    const isAdmin = groups.includes('ADMIN');
    const canIntake = isAdmin || groups.includes('PHLEBOTOMIST');
    const canTti = isAdmin || groups.includes('LAB_TECH');
    const canSos = isAdmin || groups.includes('HOSPITAL_STAFF') || groups.includes('HOSPITAL');
    const canTriage = canSos || canTti;

    switch (this.portal()) {
      case 'donor':
        return [
          { label: 'Dashboard', icon: 'layout-dashboard' },
          { label: 'Digital Donor ID', icon: 'qr-code' },
          { label: 'Eligibility Wizard', icon: 'clipboard-check' },
          { label: 'Book Donation Slot', icon: 'calendar-days', route: '/donor/book-slot' },
          { label: 'Vitals & TTI History', icon: 'activity' },
          { label: 'Geofenced Alerts', icon: 'bell-ring' },
        ];
      case 'lab': {
        const items: NavItem[] = [];
        if (canIntake) items.push({ label: 'ISBT-128 Intake', icon: 'scan-barcode', route: '/lab/blood-intake' });
        if (canTti) items.push({ label: 'TTI Screening', icon: 'flask-conical', route: '/lab/tti-screening' });
        if (canTriage) items.push({ label: 'SOS Triage', icon: 'bot', route: '/hospital/sos-triage' });
        items.push(
          { label: 'Component Splitter', icon: 'split' },
          { label: 'FEFO Inventory', icon: 'layout-grid' },
        );
        return items;
      }
      case 'hospital': {
        const items: NavItem[] = [];
        if (canSos) items.push({ label: 'Emergency SOS', icon: 'asterisk', route: '/hospital/sos-requisition' });
        if (canTriage) items.push({ label: 'SOS Triage', icon: 'bot', route: '/hospital/sos-triage' });
        items.push(
          { label: 'SOS Donor Broadcast', icon: 'megaphone' },
          { label: 'Cross-Match & Transit', icon: 'truck' },
          { label: 'Hemovigilance', icon: 'shield' },
          { label: 'Admin Command', icon: 'shield-check' },
        );
        return items;
      }
    }
  });

  constructor() {
    this.sos.connect();
  }

  logout(): void {
    this.session.clear();
    this.auth.logout();
    void this.router.navigate(['/signin']);
  }
}
