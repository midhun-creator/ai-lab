import { type BeforeApplicationShutdown, Injectable } from '@nestjs/common';
import type { MessageStreamEvent } from '@ailab/contracts';

type Listener = (event: MessageStreamEvent) => void;

/**
 * Live message events for the people who have the app open (GET /v1/messages/stream).
 * In-memory for a single API instance, like the login throttle; moves to Redis pub/sub when
 * the API is scaled out. Nothing depends on it for correctness: the client also refetches.
 */
@Injectable()
export class MessageBus implements BeforeApplicationShutdown {
  private readonly listeners = new Map<string, Set<Listener>>();
  /** Open streams, ended on shutdown so they don't keep the server from stopping. */
  private readonly streams = new Set<() => void>();

  track(close: () => void): () => void {
    this.streams.add(close);
    return () => this.streams.delete(close);
  }

  beforeApplicationShutdown() {
    for (const close of [...this.streams]) close();
    this.streams.clear();
  }

  subscribe(userId: string, fn: Listener): () => void {
    let set = this.listeners.get(userId);
    if (!set) this.listeners.set(userId, (set = new Set()));
    set.add(fn);
    return () => {
      set.delete(fn);
      if (!set.size) this.listeners.delete(userId);
    };
  }

  publish(userIds: Iterable<string>, event: MessageStreamEvent, except?: string) {
    for (const id of new Set(userIds)) {
      if (id === except) continue;
      for (const fn of this.listeners.get(id) ?? []) {
        try {
          fn(event);
        } catch {
          /* a broken stream must not stop the others */
        }
      }
    }
  }

  online(userId: string) {
    return this.listeners.has(userId);
  }
}
