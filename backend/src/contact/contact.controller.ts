import { Body, Controller, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  ErrorResponseDto,
  MessageResponseDto,
} from '../common/dto/response.dto';
import { ContactService } from './contact.service';
import { CreateContactDto } from './dto/create-contact.dto';

@ApiTags('Contact')
@Controller('contact')
export class ContactController {
  constructor(private readonly contactService: ContactService) {}

  @ApiOperation({ summary: 'Send a contact-form message' })
  @ApiBody({ type: CreateContactDto })
  @ApiResponse({
    type: MessageResponseDto,
    status: 201,
    description: 'Contact message sent.',
  })
  @ApiResponse({
    type: ErrorResponseDto,
    status: 400,
    description: 'Invalid contact message.',
  })
  @ApiResponse({
    type: ErrorResponseDto,
    status: 429,
    description: 'Too many contact messages.',
  })
  @ApiResponse({
    type: ErrorResponseDto,
    status: 500,
    description: 'Contact message could not be delivered.',
  })
  @Post()
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  send(@Body() dto: CreateContactDto) {
    return this.contactService.send(dto);
  }
}
