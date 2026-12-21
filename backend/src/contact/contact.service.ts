import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { AppsScriptMailService } from '../mail/apps-script-mail.service';
import type { CreateContactDto } from './dto/create-contact.dto';
import { BadRequestException } from '@nestjs/common';

@Injectable()
export class ContactService {
  private readonly logger = new Logger(ContactService.name);

  constructor(private readonly mailService: AppsScriptMailService) {}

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

    try {
      await this.mailService.sendMail({
        to: dto.email,
        subject: 'پیامت رسید، ممنونم',
        text: [
          `سلام ${dto.name} عزیز،`,
          '',
          'پیامت به دستم رسید. ممنون که وقت گذاشتی و برام نوشتی.',
          'در اولین فرصت می‌خونمش و اگه لازم بود، جواب می‌دم.',
          '',
          '— احسان',
        ].join('\n'),
        replyTo: adminEmail,
      });
    } catch (error) {
      this.logger.error(
        `Contact thank-you email failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    // Audit without any sender-supplied content or address.
    this.logger.log({ action: 'contact.message_sent' });
    return { message: 'Contact message sent.' };
  }
}
