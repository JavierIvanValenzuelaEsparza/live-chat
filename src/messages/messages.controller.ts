import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { MessagesService } from './messages.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/user.decorator';
import { User } from '../users/schemas/user.schema';

class CreateMessageDto {
  room: string;
  text: string;
}

class UpdateMessageDto {
  text: string;
}

@Controller('messages')
@UseGuards(JwtAuthGuard)
export class MessagesController {
  constructor(private readonly messagesService: MessagesService) {}

  @Post()
  async create(
    @Body(ValidationPipe) createMessageDto: CreateMessageDto,
    @CurrentUser() user: User,
  ) {
    const { room, text } = createMessageDto;
    return this.messagesService.create(
      (user._id as any).toString(),
      user.username,
      room,
      text,
    );
  }

  @Get('rooms')
  async getAllRooms() {
    return this.messagesService.findAllRooms();
  }

  @Get('room/:room')
  async getMessagesByRoom(@Param('room') room: string) {
    return this.messagesService.findByRoom(room);
  }

  @Get('user')
  async getUserMessages(@CurrentUser() user: User, @Query('room') room?: string) {
    return this.messagesService.getUserMessages((user._id as any).toString(), room);
  }

  @Get(':id')
  async getMessageById(@Param('id') id: string) {
    return this.messagesService.findMessageById(id);
  }

  @Get(':id/history')
  async getMessageHistory(@Param('id') id: string) {
    return this.messagesService.getMessageHistory(id);
  }

  @Put(':id')
  async updateMessage(
    @Param('id') id: string,
    @Body(ValidationPipe) updateMessageDto: UpdateMessageDto,
    @CurrentUser() user: User,
  ) {
    return this.messagesService.updateMessage(
      id,
      updateMessageDto.text,
      (user._id as any).toString(),
    );
  }

  @Delete(':id')
  async deleteMessage(@Param('id') id: string, @CurrentUser() user: User) {
    await this.messagesService.deleteMessage(id, (user._id as any).toString());
    return { message: 'Message deleted successfully' };
  }
}
