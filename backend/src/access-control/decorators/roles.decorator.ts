import { SetMetadata } from '@nestjs/common';

import type { RoleName } from '../../roles/constants/role.constants';

export const ROLES_KEY = 'roles';
export const ANY_AUTHENTICATED_ROLE_KEY = 'anyAuthenticatedRole';

export const Roles = (...roles: RoleName[]) => SetMetadata(ROLES_KEY, roles);

// Explicit opt-out of role restriction for a route guarded by RolesGuard:
// any authenticated role may pass. Without @Roles(...) or this marker the
// guard fails closed, so a forgotten decorator can never silently open a
// route to every authenticated user.
export const AllowAnyAuthenticatedRole = () =>
  SetMetadata(ANY_AUTHENTICATED_ROLE_KEY, true);
