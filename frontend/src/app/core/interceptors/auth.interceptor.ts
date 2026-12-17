import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { from, switchMap } from 'rxjs';
import { AuthService } from '../services/auth.service';

const API_BASE_URL = 'http://localhost:3000/api';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(API_BASE_URL)) {
    return next(req);
  }

  const auth = inject(AuthService);

  return from(auth.getValidToken()).pipe(
    switchMap((token) => {
      if (!token) {
        return next(req);
      }

      const authedReq = req.clone({
        setHeaders: {
          Authorization: `Bearer ${token}`,
        },
      });
      return next(authedReq);
    }),
  );
};
