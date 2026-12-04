// WS /stream (HALLEY-SPEC §5.8). Browsers can't put a bearer token on a WebSocket, so the client
// trades its access token for a single-use 30-second ticket and connects with `?ticket=`.
import { Controller, HttpCode, OnModuleDestroy, OnModuleInit, Post, UseGuards } from '@nestjs/common';
import { OnGatewayConnection, OnGatewayDisconnect, WebSocketGateway } from '@nestjs/websockets';
import type { IncomingMessage } from 'node:http';
import type { Subscription } from 'rxjs';
import type { WebSocket } from 'ws';
import { AuthGuard, CurrentUser, type AuthedUser } from '../common/auth.guard';
import { randomToken } from '../common/crypto';
import { EventsService } from '../infra/events.service';
import { RedisService } from '../infra/redis.service';

@UseGuards(AuthGuard)
@Controller('stream')
export class StreamController {
  constructor(private readonly redis: RedisService) {}

  @HttpCode(200)
  @Post('ticket')
  async ticket(@CurrentUser() me: AuthedUser) {
    const ticket = randomToken(24);
    await this.redis.client.set(`ws-ticket:${ticket}`, me.id, 'EX', 30);
    return { ticket };
  }
}

@WebSocketGateway({ path: '/stream' })
export class StreamGateway implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit, OnModuleDestroy {
  private readonly sockets = new Map<WebSocket, string>();
  private sub?: Subscription;

  constructor(
    private readonly redis: RedisService,
    private readonly events: EventsService,
  ) {}

  onModuleInit() {
    this.sub = this.events.stream.subscribe(({ userId, event }) => {
      const payload = JSON.stringify(event);
      for (const [socket, owner] of this.sockets) {
        if ((userId === null || owner === userId) && socket.readyState === socket.OPEN) socket.send(payload);
      }
    });
  }

  onModuleDestroy() {
    this.sub?.unsubscribe();
    for (const socket of this.sockets.keys()) socket.close();
  }

  async handleConnection(socket: WebSocket, req: IncomingMessage) {
    const ticket = new URL(req.url ?? '', 'http://localhost').searchParams.get('ticket') ?? '';
    // GETDEL: a ticket opens exactly one socket.
    const userId = ticket ? await this.redis.client.getdel(`ws-ticket:${ticket}`) : null;
    if (!userId) return socket.close(4401, 'unauthenticated');
    this.sockets.set(socket, userId);
  }

  handleDisconnect(socket: WebSocket) {
    this.sockets.delete(socket);
  }
}
