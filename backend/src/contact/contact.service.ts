import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { AppsScriptMailService } from '../mail/apps-script-mail.service';
import { MailService } from '../mail/mail.service';
import type { CreateContactDto } from './dto/create-contact.dto';
import { BadRequestException } from '@nestjs/common';

@Injectable()
export class ContactService {
  private readonly logger = new Logger(ContactService.name);

  constructor(
    private readonly mailService: AppsScriptMailService,
    private readonly userMail: MailService,
  ) {}

  async send(dto: CreateContactDto): Promise<{ message: string }> {
    // Defense in depth behind the DTO: name/email end up in the subject
    // and reply-to headers, so CR/LF or control characters are refused
    // here too, and lengths are re-capped before any mail is sent.
    const headerUnsafe = /[\r\n\u0000-\u001f\u007f]/;
    if (
      headerUnsafe.test(dto.name) ||
      headerUnsafe.test(dto.email) ||
      dto.name.length > 100 ||
      dto.email.length > 254 ||
      dto.message.length > 5000
    ) {
      throw new BadRequestException('Invalid contact message.');
    }
    const adminEmail = this.mailService.adminEmail;

    try {
      await this.mailService.sendMail({
        to: adminEmail,
        subject: `پیام جدید از فرم تماس وبلاگ: ${dto.name}`,
        text: [`نام: ${dto.name}`, `ایمیل: ${dto.email}`, '', dto.message].join(
          '\n',
        ),
        replyTo: dto.email,
      });
    } catch (error) {
      this.logger.error(
        `Contact admin email failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      throw new InternalServerErrorException(
        'Failed to send contact message.',
        { cause: error },
      );
    }

    // Thank-you goes through the shared templated mail path
    // (multipart text+HTML, name HTML-escaped); its failure is
    // logged inside MailService and never fails the contact send.
    await this.userMail.sendContactThankYou(dto.email, dto.name);

    // Audit without any sender-supplied content or address.
    this.logger.log({ action: 'contact.message_sent' });
    return { message: 'Contact message sent.' };
  }
}
