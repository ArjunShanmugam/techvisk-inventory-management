import { SetMetadata } from '@nestjs/common';
import { AppRole } from './auth.types';

export const ROLES_KEY = 'roles';

/**
 * Restricts a controller or route handler to users possessing at least one of the specified realm roles.
 */
export const Roles = (...roles: AppRole[]) => SetMetadata(ROLES_KEY, roles);
