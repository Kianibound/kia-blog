import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { AdminUsersQueryDto } from '../../admin/dto/admin-users-query.dto';
import { CreateCommentDto } from '../../comments/dto/create-comment.dto';
import { UpdateProfileDto } from '../../users/dto/update-profile.dto';
import { CreatePostDto } from './create-post.dto';
import { PaginationQueryDto } from './pagination-query.dto';

// DTO length/pagination caps. Pagination limit max stays 50 because the
// frontend pages at limit=50 (sitemap, search suggestions, post feed);
// search is capped at 100, matching the frontend's own slice.
describe('DTO caps', () => {
  const properties = async (dto: object) =>
    (await validate(dto)).map((error) => error.property);

  it('caps pagination limit at 50 and search at 100', async () => {
    await expect(
      properties(
        plainToInstance(PaginationQueryDto, { page: 1, limit: 50 }),
      ),
    ).resolves.toEqual([]);
    await expect(
      properties(
        plainToInstance(PaginationQueryDto, { page: 1, limit: 51 }),
      ),
    ).resolves.toContain('limit');
    await expect(
      properties(
        plainToInstance(PaginationQueryDto, { search: 'x'.repeat(101) }),
      ),
    ).resolves.toContain('search');
    await expect(
      properties(
        plainToInstance(PaginationQueryDto, { search: 'x'.repeat(100) }),
      ),
    ).resolves.toEqual([]);
  });

  it('caps admin user search at 100', async () => {
    await expect(
      properties(
        plainToInstance(AdminUsersQueryDto, { search: 'x'.repeat(101) }),
      ),
    ).resolves.toContain('search');
  });

  it('caps post title at 300', async () => {
    await expect(
      properties(
        plainToInstance(CreatePostDto, {
          title: 'x'.repeat(301),
          content: 'body',
        }),
      ),
    ).resolves.toContain('title');
    await expect(
      properties(
        plainToInstance(CreatePostDto, {
          title: 'x'.repeat(300),
          content: 'body',
        }),
      ),
    ).resolves.toEqual([]);
  });

  it('caps comment content at 5000', async () => {
    await expect(
      properties(
        plainToInstance(CreateCommentDto, { content: 'x'.repeat(5001) }),
      ),
    ).resolves.toContain('content');
  });

  it('caps profile name at 60 and trims it', async () => {
    await expect(
      properties(
        plainToInstance(UpdateProfileDto, { name: 'x'.repeat(61) }),
      ),
    ).resolves.toContain('name');
    const dto = plainToInstance(UpdateProfileDto, { name: '  Ehsan  ' });
    expect(dto.name).toBe('Ehsan');
    await expect(properties(dto)).resolves.toEqual([]);
  });
});
