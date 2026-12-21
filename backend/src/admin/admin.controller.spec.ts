import { jest } from '@jest/globals';
import { ConflictException } from '@nestjs/common';

import type { AccessTokenPayload } from '../access-control/types/access-token-payload.type';
import { ROLE } from '../roles/constants/role.constants';
import type { UsersService } from '../users/users.service';
import { AdminController } from './admin.controller';

// Lockout guards: an admin cannot change their own role, delete or
// deactivate themselves, and the last active ADMIN cannot be demoted,
// deactivated or deleted.
describe('AdminController lockout guards', () => {
  const admin: AccessTokenPayload = {
    sub: 'admin-1',
    email: 'admin@example.com',
    role: ROLE.ADMIN,
    sid: 'session-1',
  };

  const createFixture = (
    target: { role: { name: string } | null; disabledAt: Date | null },
    activeAdminCount = 1,
  ) => {
    const usersService = {
      findAdminById: jest.fn(async () => ({ id: 'target-1', ...target })),
      findAdminUsers: jest.fn(async () => ({
        data: Array.from({ length: activeAdminCount }, (_, index) => ({
          id: `admin-row-${index}`,
          disabledAt: null,
        })),
        meta: {
          page: 1,
          limit: 100,
          total: activeAdminCount,
          totalPages: 1,
        },
      })),
      updateRole: jest.fn(async () => ({ id: 'target-1' })),
      deleteUser: jest.fn(async () => ({ id: 'target-1' })),
      deactivateAuthor: jest.fn(async () => ({ id: 'target-1' })),
      blockUser: jest.fn(async () => ({ id: 'target-1' })),
    };
    const controller = new AdminController(
      usersService as unknown as UsersService,
    );
    return { controller, usersService };
  };

  const lastAdmin = { role: { name: ROLE.ADMIN }, disabledAt: null };

  it('refuses changing your own role', async () => {
    const { controller, usersService } = createFixture(lastAdmin);
    await expect(
      controller.updateUserRole('admin-1', { role: ROLE.USER }, admin),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(usersService.updateRole).not.toHaveBeenCalled();
  });

  it('refuses demoting the last active ADMIN', async () => {
    const { controller, usersService } = createFixture(lastAdmin, 1);
    await expect(
      controller.updateUserRole('target-1', { role: ROLE.USER }, admin),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(usersService.updateRole).not.toHaveBeenCalled();
  });

  it('allows demoting an ADMIN when another active ADMIN remains', async () => {
    const { controller, usersService } = createFixture(lastAdmin, 2);
    await expect(
      controller.updateUserRole('target-1', { role: ROLE.USER }, admin),
    ).resolves.toEqual({ id: 'target-1' });
    expect(usersService.updateRole).toHaveBeenCalledWith(
      'target-1',
      ROLE.USER,
    );
  });

  it('refuses deleting yourself and deleting the last active ADMIN', async () => {
    const self = createFixture(lastAdmin);
    await expect(
      self.controller.deleteUser('admin-1', admin),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(self.usersService.deleteUser).not.toHaveBeenCalled();

    const last = createFixture(lastAdmin, 1);
    await expect(
      last.controller.deleteUser('target-1', admin),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(last.usersService.deleteUser).not.toHaveBeenCalled();
  });

  it('refuses deactivating/blocking yourself or the last active ADMIN', async () => {
    const { controller, usersService } = createFixture(lastAdmin, 1);
    await expect(
      controller.deactivateAuthor('admin-1', admin),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      controller.deactivateAuthor('target-1', admin),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      controller.blockUser('target-1', admin),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(usersService.deactivateAuthor).not.toHaveBeenCalled();
    expect(usersService.blockUser).not.toHaveBeenCalled();
  });

  it('still delegates ordinary targets', async () => {
    const { controller, usersService } = createFixture({
      role: { name: ROLE.USER },
      disabledAt: null,
    });
    await expect(controller.deleteUser('target-1', admin)).resolves.toEqual({
      id: 'target-1',
    });
    expect(usersService.deleteUser).toHaveBeenCalledWith(
      'target-1',
      'admin-1',
    );
  });
});
