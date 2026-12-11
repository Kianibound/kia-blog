import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { AppsScriptMailService } from '../mail/apps-script-mail.service';
import type { CreateContactDto } from './dto/create-contact.dto';

@Injectable()
export class ContactService {
  private readonly logger = new Logger(ContactService.name);

  constructor(private readonly mailService: AppsScriptMailService) {}

  async send(dto: CreateContactDto): Promise<{ message: string }> {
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

    return { message: 'Contact message sent.' };
  }
}
