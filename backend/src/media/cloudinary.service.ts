import {
  Injectable,
  InternalServerErrorException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary, UploadApiResponse } from 'cloudinary';
import type { Multer } from 'multer';

import { ROLE } from '../roles/constants/role.constants';
import type { RoleName } from '../roles/constants/role.constants';

@Injectable()
export class CloudinaryService {
  constructor(private readonly configService: ConfigService) {
    cloudinary.config({
      cloud_name: this.configService.getOrThrow<string>(
        'CLOUDINARY_CLOUD_NAME',
      ),
      api_key: this.configService.getOrThrow<string>('CLOUDINARY_API_KEY'),
      api_secret: this.configService.getOrThrow<string>(
        'CLOUDINARY_API_SECRET',
      ),
    });
  }

  uploadImage(file: Express.Multer.File): Promise<UploadApiResponse> {
    return new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          resource_type: 'image',
          folder: 'kia-blog',
          // Server-side format allowlist (the multipart MIME check is
          // client-supplied and spoofable): anything else is refused by
          // Cloudinary before it is stored.
          allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
          // Never return embedded metadata (EXIF/GPS) to callers.
          image_metadata: false,
          // Cap the stored original: at most 1600px wide, quality 80.
          // Display sizes are requested per context via delivery URLs.
          // strip_profile drops the embedded ICC/EXIF profile from the
          // stored original.
          transformation: {
            width: 1600,
            crop: 'limit',
            quality: 80,
            flags: 'strip_profile',
          },
        },
        (error, result) => {
          if (error || !result) {
            reject(new InternalServerErrorException('Failed to upload image.'));
            return;
          }

          resolve(result);
        },
      );

      uploadStream.end(file.buffer);
    });
  }

  async deleteImage(publicId: string) {
    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
      invalidate: true,
    });

    return result;
  }


}
