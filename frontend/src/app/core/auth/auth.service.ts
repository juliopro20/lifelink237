import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../api/environment';
import { AuthTokens, AuthUser } from '../api/api.models';
import { SosSocketService } from '../api/sos-socket.service';
import { WorkspaceSessionService } from '../../features/portal/services/workspace-session.service';

const TOKEN_KEY = 'lifelink237.tokens';
const USER_KEY = 'lifelink237.user';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly sos = inject(SosSocketService);
  private readonly session = inject(WorkspaceSessionService);
  private refreshInFlight: Promise<AuthTokens> | null = null;
  private ensureInFlight: Promise<void> | null = null;

  readonly tokens = signal<AuthTokens | null>(this.read<AuthTokens>(TOKEN_KEY));
  readonly user = signal<AuthUser | null>(this.read<AuthUser>(USER_KEY));
  readonly ready = signal(false);
  readonly idToken = computed(() => this.tokens()?.IdToken ?? this.tokens()?.AccessToken ?? null);
  readonly refreshToken = computed(() => this.tokens()?.RefreshToken ?? null);
  readonly isAuthenticated = computed(() => {
    const token = this.idToken();
    return !!token && !this.isTokenExpired(token) && !!this.user();
  });

  ensureLoaded(): Promise<void> {
    if (this.ensureInFlight) return this.ensureInFlight;
    this.ensureInFlight = this.doEnsureLoaded().finally(() => {
      this.ensureInFlight = null;
    });
    return this.ensureInFlight;
  }

  private async doEnsureLoaded(): Promise<void> {
    const token = this.idToken();
    if (token && this.isTokenExpired(token) && this.refreshToken()) {
      try {
        await this.refresh();
        if (!this.user()) await this.loadMe();
      } catch {
        this.logout();
      }
    } else if (token && !this.user()) {
      try {
        await this.loadMe();
      } catch {
        this.logout();
      }
    } else if (!token) {
      this.tokens.set(null);
      this.user.set(null);
    }
    this.ready.set(true);
  }

  async login(email: string, password: string, rememberWorkstation = false): Promise<AuthUser> {
    const response = await firstValueFrom(
      this.http.post<{ tokens: AuthTokens; rememberWorkstation: boolean }>(
        `${environment.apiBaseUrl}/api/v1/auth/login`,
        { email, password, rememberWorkstation },
      ),
    );
    this.session.clear();
    this.user.set(null);
    this.saveTokens(response.tokens, rememberWorkstation);
    try {
      const user = await this.loadMe();
      this.ready.set(true);
      return user;
    } catch (err) {
      this.logout();
      throw err;
    }
  }

  refresh(): Promise<AuthTokens> {
    if (this.refreshInFlight) return this.refreshInFlight;
    const token = this.refreshToken();
    if (!token) return Promise.reject(new Error('No refresh token available'));
    this.refreshInFlight = firstValueFrom(
      this.http.post<{ tokens: AuthTokens }>(`${environment.apiBaseUrl}/api/v1/auth/refresh`, { refreshToken: token }),
    )
      .then((response) => {
        const merged: AuthTokens = { ...(this.tokens() ?? response.tokens), ...response.tokens };
        this.saveTokens(merged, !!localStorage.getItem(TOKEN_KEY));
        this.ready.set(true);
        return merged;
      })
      .finally(() => {
        this.refreshInFlight = null;
      });
    return this.refreshInFlight;
  }

  async loadMe(): Promise<AuthUser> {
    const response = await firstValueFrom(
      this.http.get<{ user: AuthUser }>(`${environment.apiBaseUrl}/api/v1/auth/me`),
    );
    this.user.set(response.user);
    this.write(USER_KEY, response.user, !!localStorage.getItem(TOKEN_KEY));
    this.ready.set(true);
    return response.user;
  }

  logout(): void {
    this.clearStorage();
    this.tokens.set(null);
    this.user.set(null);
    this.ready.set(true);
    this.session.clear();
    this.sos.disconnect();
  }

  isTokenExpired(token: string): boolean {
    try {
      const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const payload = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')));
      return !payload.exp || payload.exp * 1000 - 60_000 <= Date.now();
    } catch {
      return true;
    }
  }

  private saveTokens(tokens: AuthTokens, remember: boolean): void {
    this.tokens.set(tokens);
    this.write(TOKEN_KEY, tokens, remember);
  }

  private write<T>(key: string, value: T, remember: boolean): void {
    const target = remember ? localStorage : sessionStorage;
    const other = remember ? sessionStorage : localStorage;
    other.removeItem(key);
    target.setItem(key, JSON.stringify(value));
  }

  private read<T>(key: string): T | null {
    const raw = sessionStorage.getItem(key) ?? localStorage.getItem(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  private clearStorage(): void {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }
}
