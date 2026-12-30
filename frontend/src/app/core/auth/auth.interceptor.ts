import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { AuthService } from './auth.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const isAuthEndpoint = req.url.includes('/api/v1/auth/login') || req.url.includes('/api/v1/auth/refresh');
  const token = auth.idToken();

  const authorized =
    !isAuthEndpoint && token && !auth.isTokenExpired(token)
      ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
      : req;

  return next(authorized).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status === 401 && !isAuthEndpoint && auth.refreshToken()) {
        return from(auth.refresh()).pipe(
          catchError(() => {
            auth.logout();
            return throwError(() => err);
          }),
          switchMap(() => {
            const refreshed = auth.idToken();
            if (!refreshed || auth.isTokenExpired(refreshed)) return throwError(() => err);
            return next(req.clone({ setHeaders: { Authorization: `Bearer ${refreshed}` } }));
          }),
        );
      }
      return throwError(() => err);
    }),
  );
};
