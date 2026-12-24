import { jest } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import type { AppsScriptMailService } from '../mail/apps-script-mail.service';
import type { MailService } from '../mail/mail.service';
import { ContactService } from './contact.service';
import { CreateContactDto } from './dto/create-contact.dto';

// Name/email land in mail headers: CR/LF (header injection) is rejected
// at the DTO and again in the service, and lengths are capped.
describe('contact CRLF and length guards', () => {
  const valid = {
    name: 'Ehsan',
    email: 'ehsan@example.com',
    message: 'Hello, this is a long enough message.',
  };

  it('DTO rejects CR/LF in name and email', async () => {
    for (const dto of [
      { ...valid, name: 'Ehsan\r\nBcc: victim@example.com' },
      { ...valid, name: 'Ehsan\nSubject: spam' },
      { ...valid, email: 'ehsan@example.com\r\nBcc: victim@example.com' },
    ]) {
      const errors = await validate(plainToInstance(CreateContactDto, dto));
      expect(errors.length).toBeGreaterThan(0);
    }
  });

  it('DTO rejects overlong fields and accepts a normal message', async () => {
    const tooLong = await validate(
      plainToInstance(CreateContactDto, {
        ...valid,
        name: 'x'.repeat(101),
        message: 'y'.repeat(5001),
      }),
    );
    expect(tooLong.map((error) => error.property)).toEqual(
      expect.arrayContaining(['name', 'message']),
    );
    await expect(
      validate(plainToInstance(CreateContactDto, valid)),
    ).resolves.toEqual([]);
  });

  it('service refuses header injection even if the DTO is bypassed', async () => {
    const mailService = {
      adminEmail: 'admin@example.com',
      sendMail: jest.fn(async () => undefined),
    };
    const service = new ContactService(
      mailService as unknown as AppsScriptMailService,
      {
        sendContactThankYou: jest.fn(async () => undefined),
      } as unknown as MailService,
    );
    await expect(
      service.send({ ...valid, name: 'Ehsan\r\nBcc: victim@example.com' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.send({ ...valid, message: 'y'.repeat(5001) }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(mailService.sendMail).not.toHaveBeenCalled();
  });
});
