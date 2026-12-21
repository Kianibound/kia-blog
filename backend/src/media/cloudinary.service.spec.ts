import { jest } from '@jest/globals';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary } from 'cloudinary';

import { CloudinaryService } from './cloudinary.service';

type UploadCallback = (
  error: Error | null,
  result?: { secure_url: string; public_id: string },
) => void;

describe('CloudinaryService', () => {
  it('caps uploads, allowlists formats and strips embedded profiles', async () => {
    const config = {
      getOrThrow: jest.fn(() => 'test-value'),
    } as unknown as ConfigService;
    const service = new CloudinaryService(config);
    const file = { buffer: Buffer.from('image') } as Express.Multer.File;

    const end = jest.fn();
    const uploadStream = jest.fn(
      (options: unknown, callback: UploadCallback) => {
        void options;
        void callback;
        return { end };
      },
    );
    const spy = jest
      .spyOn(cloudinary.uploader, 'upload_stream')
      .mockImplementation(
        uploadStream as unknown as typeof cloudinary.uploader.upload_stream,
      );

    try {
      const promise = service.uploadImage(file);
      const callback = uploadStream.mock.calls[0][1];
      callback(null, {
        secure_url: 'https://res.cloudinary.com/demo/image/upload/x.jpg',
        public_id: 'kia-blog/x',
      });

      await expect(promise).resolves.toMatchObject({
        public_id: 'kia-blog/x',
      });
      expect(uploadStream).toHaveBeenCalledWith(
        expect.objectContaining({
          resource_type: 'image',
          folder: 'kia-blog',
          allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
          image_metadata: false,
          transformation: {
            width: 1600,
            crop: 'limit',
            quality: 80,
            flags: 'strip_profile',
          },
        }),
        expect.any(Function),
      );
      expect(end).toHaveBeenCalledWith(file.buffer);
    } finally {
      spy.mockRestore();
    }
  });
});
