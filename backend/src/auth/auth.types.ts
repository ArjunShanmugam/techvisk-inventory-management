export type AppRole = 'admin' | 'manager' | 'employee';

export interface AuthenticatedUser {
  sub: string;
  preferred_username: string;
  email?: string;
  name?: string;
  roles: string[];
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}
