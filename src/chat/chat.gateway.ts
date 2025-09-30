import {
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { MessagesService } from '../messages/messages.service';
import { AuthService } from '../auth/auth.service';

interface AuthenticatedSocket extends Socket {
  user?: {
    id: string;
    username: string;
    email: string;
  };
}

@WebSocketGateway({
  cors: {
    origin: '*',
    credentials: true,
  },
  namespace: '/chat',
})
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private connectedUsers = new Map<
    string,
    { socketId: string; username: string; room?: string }
  >();

  constructor(
    private readonly messagesService: MessagesService,
    private readonly jwtService: JwtService,
    private readonly authService: AuthService,
  ) {}

  async handleConnection(client: AuthenticatedSocket) {
    try {
      const handshake = client.handshake as {
        auth?: { token?: string };
        headers?: { authorization?: string };
      };

      const token =
        handshake.auth?.token ||
        (handshake.headers?.authorization
          ? handshake.headers.authorization.replace('Bearer ', '')
          : undefined);

      if (!token) {
        client.disconnect();
        return;
      }

      const payload = this.jwtService.verify<{
        sub: string;
        username: string;
        email: string;
      }>(token);
      const user = await this.authService.validateUser(payload);

      if (!user) {
        client.disconnect();
        return;
      }

      client.user = {
        id: (user._id as any).toString(),
        username: user.username,
        email: user.email,
      };

      this.connectedUsers.set(client.id, {
        socketId: client.id,
        username: user.username,
      });

      console.log(`User ${user.username} connected with socket ${client.id}`);
    } catch (error) {
      console.log('Authentication failed:', error.message);
      client.disconnect();
    }
  }

  handleDisconnect(client: AuthenticatedSocket) {
    if (client.user) {
      const userInfo = this.connectedUsers.get(client.id);
      if (userInfo?.room) {
        this.server.to(userInfo.room).emit('userLeft', {
          message: `${client.user.username} salió de la sala`,
          username: client.user.username,
        });
      }
      this.connectedUsers.delete(client.id);
      console.log(`User ${client.user.username} disconnected`);
    }
  }

  @SubscribeMessage('joinRoom')
  async handleJoin(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { room: string },
  ) {
    if (!client.user) {
      client.emit('error', { message: 'Not authenticated' });
      return;
    }

    const { room } = data;
    client.join(room);

    const userInfo = this.connectedUsers.get(client.id);
    if (userInfo) {
      userInfo.room = room;
      this.connectedUsers.set(client.id, userInfo);
    }

    const history = await this.messagesService.findByRoom(room);
    client.emit('history', history);

    this.server.to(room).emit('userJoined', {
      message: `${client.user.username} entró a la sala`,
      username: client.user.username,
      userId: client.user.id,
    });
  }

  @SubscribeMessage('sendMessage')
  async handleMessage(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() msg: { room: string; text: string },
  ) {
    if (!client.user) {
      client.emit('error', { message: 'Not authenticated' });
      return;
    }

    const { room, text } = msg;
    const saved = await this.messagesService.create(
      client.user.id,
      client.user.username,
      room,
      text,
    );

    this.server.to(room).emit('newMessage', saved);
  }

  @SubscribeMessage('editMessage')
  async handleEditMessage(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { messageId: string; text: string; room: string },
  ) {
    if (!client.user) {
      client.emit('error', { message: 'Not authenticated' });
      return;
    }

    try {
      const updated = await this.messagesService.updateMessage(
        data.messageId,
        data.text,
        client.user.id,
      );

      this.server.to(data.room).emit('messageEdited', updated);
    } catch (error) {
      client.emit('error', { message: error.message });
    }
  }

  @SubscribeMessage('deleteMessage')
  async handleDeleteMessage(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { messageId: string; room: string },
  ) {
    if (!client.user) {
      client.emit('error', { message: 'Not authenticated' });
      return;
    }

    try {
      await this.messagesService.deleteMessage(data.messageId, client.user.id);
      this.server
        .to(data.room)
        .emit('messageDeleted', { messageId: data.messageId });
    } catch (error) {
      client.emit('error', { message: error.message });
    }
  }

  @SubscribeMessage('getOnlineUsers')
  handleGetOnlineUsers(@ConnectedSocket() client: AuthenticatedSocket) {
    const onlineUsers = Array.from(this.connectedUsers.values()).map(
      (user) => ({
        username: user.username,
        room: user.room,
      }),
    );

    client.emit('onlineUsers', onlineUsers);
  }
}
