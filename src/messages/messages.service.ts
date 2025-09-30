import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Message } from './schemas/messages.schema';
import { HistoryMessage } from './schemas/history-message.schema';

@Injectable()
export class MessagesService {
  constructor(
    @InjectModel(Message.name) private readonly messageModel: Model<Message>,
    @InjectModel(HistoryMessage.name)
    private readonly historyMessageModel: Model<HistoryMessage>,
  ) {}

  async create(
    userId: string,
    username: string,
    room: string,
    text: string,
  ): Promise<Message> {
    const msg = new this.messageModel({
      userId: new Types.ObjectId(userId),
      username,
      room,
      text,
    });
    return msg.save();
  }

  async findByRoom(room: string): Promise<Message[]> {
    return this.messageModel
      .find({ room })
      .populate('userId', 'username email')
      .sort({ createdAt: 1 })
      .exec();
  }

  async findAllRooms(): Promise<string[]> {
    const rooms = await this.messageModel.distinct('room').exec();
    return rooms;
  }

  async findMessageById(id: string): Promise<Message | null> {
    return this.messageModel
      .findById(id)
      .populate('userId', 'username email')
      .exec();
  }

  async updateMessage(
    id: string,
    text: string,
    userId: string,
  ): Promise<Message> {
    const message = await this.messageModel.findById(id);
    if (!message || message.userId.toString() !== userId) {
      throw new Error('Message not found or unauthorized');
    }

    await this.createHistoryEntry(message, 'edit');

    message.text = text;
    message.updatedAt = new Date();
    return message.save();
  }

  async deleteMessage(id: string, userId: string): Promise<void> {
    const message = await this.messageModel.findById(id);
    if (!message || message.userId.toString() !== userId) {
      throw new Error('Message not found or unauthorized');
    }

    await this.createHistoryEntry(message, 'delete');
    await this.messageModel.findByIdAndDelete(id);
  }

  private async createHistoryEntry(
    message: Message,
    action: 'edit' | 'delete',
  ): Promise<void> {
    const historyEntry = new this.historyMessageModel({
      userId: message.userId,
      username: message.username,
      room: message.room,
      text: message.text,
      originalMessageId: message._id,
      isEdited: action === 'edit',
      isDeleted: action === 'delete',
      editedAt: action === 'edit' ? new Date() : undefined,
      deletedAt: action === 'delete' ? new Date() : undefined,
    });

    await historyEntry.save();
  }

  async getMessageHistory(messageId: string): Promise<HistoryMessage[]> {
    return this.historyMessageModel
      .find({ originalMessageId: messageId })
      .populate('userId', 'username email')
      .sort({ createdAt: -1 })
      .exec();
  }

  async getUserMessages(userId: string, room?: string): Promise<Message[]> {
    const query = { userId: new Types.ObjectId(userId) };
    if (room) {
      query['room'] = room;
    }

    return this.messageModel
      .find(query)
      .populate('userId', 'username email')
      .sort({ createdAt: -1 })
      .exec();
  }
}
