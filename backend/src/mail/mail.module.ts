import { Module } from '@nestjs/common';
import { AppsScriptMailService } from './apps-script-mail.service';
import { MailService } from './mail.service';

@Module({
  providers: [MailService, AppsScriptMailService],
  exports: [MailService, AppsScriptMailService],
})
export class MailModule {}
