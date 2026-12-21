import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import type { RoleName } from '../../roles/constants/role.constants';
import {
  ANY_AUTHENTICATED_ROLE_KEY,
  ROLES_KEY,
} from '../decorators/roles.decorator';
import type { AuthenticatedRequest } from '../types/authenticated-request.type';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<RoleName[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles || requiredRoles.length === 0) {
      // Fail closed: a route using RolesGuard must declare @Roles(...)
      // or explicitly opt out with @AllowAnyAuthenticatedRole(). Every
      // current RolesGuard route declares @Roles(...), so this only
      // catches future routes that forget the decorator.
      const allowAny = this.reflector.getAllAndOverride<boolean>(
        ANY_AUTHENTICATED_ROLE_KEY,
        [context.getHandler(), context.getClass()],
      );
      if (allowAny === true) {
        return true;
      }
      throw new ForbiddenException(
        'You do not have permission to access this resource.',
      );
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    if (!request.user || !requiredRoles.includes(request.user.role)) {
      throw new ForbiddenException(
        'You do not have permission to access this resource.',
      );
    }

    return true;
  }
}
