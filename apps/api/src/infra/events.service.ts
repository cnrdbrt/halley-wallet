import { Injectable } from '@nestjs/common';
import { Subject } from 'rxjs';
import type { StreamEvent } from '@halley/shared';

/** In-process fan-out to the WebSocket gateway. `userId: null` = broadcast (price ticks). */
@Injectable()
export class EventsService {
  readonly stream = new Subject<{ userId: string | null; event: StreamEvent }>();

  toUser(userId: string, event: StreamEvent) {
    this.stream.next({ userId, event });
  }
  broadcast(event: StreamEvent) {
    this.stream.next({ userId: null, event });
  }
}
