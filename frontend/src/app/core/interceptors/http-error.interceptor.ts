import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { ErrorBannerService } from '../services/error-banner.service';

export const httpErrorInterceptor: HttpInterceptorFn = (req, next) => {
  const errorBanner = inject(ErrorBannerService);

  return next(req).pipe(
    catchError((err: unknown) => {
      if (err instanceof HttpErrorResponse) {
        const body = err.error as
          | { message?: string | string[]; error?: string }
          | string
          | null;

        let displayMessage = `Request failed (${err.status || 'Network Error'})`;

        if (err.status === 0) {
          displayMessage =
            'Cannot reach backend API at http://localhost:3000. Ensure NestJS & PostgreSQL are running.';
        } else if (err.status === 401) {
          displayMessage =
            'Authentication required or session expired (401). Please sign in again.';
        } else if (err.status === 403) {
          const serverMsg =
            body && typeof body === 'object' && 'message' in body
              ? Array.isArray(body.message)
                ? body.message.join('; ')
                : body.message
              : null;
          displayMessage = serverMsg
            ? `Forbidden (403): ${serverMsg}`
            : 'Forbidden (403): Your role does not have permission for this action.';
        } else if (body && typeof body === 'object' && 'message' in body) {
          const msg = body.message;
          displayMessage = Array.isArray(msg)
            ? msg.join('; ')
            : msg || displayMessage;
        } else if (typeof body === 'string' && body.trim().length > 0) {
          displayMessage = body;
        }

        errorBanner.show(displayMessage);
      }

      return throwError(() => err);
    }),
  );
};
