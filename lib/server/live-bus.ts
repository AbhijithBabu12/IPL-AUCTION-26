/**
 * Delivery of live auction events. Sockets on this instance get an event at
 * once; sockets on other instances get it through Redis.
 */
import { appConfig } from "@/lib/config";
import type { LiveEvent } from "@/lib/domain/realtime";
import { publish } from "@/lib/server/redis";

type Deliver = (roomId: string, event: LiveEvent, source?: unknown) => void;

declare global {
  var __liveBus: { instance: string; deliver: Deliver | null } | undefined;
}

// On globalThis: Next.js can load one module twice (once per route bundle).
const bus = (globalThis.__liveBus ??= { instance: crypto.randomUUID(), deliver: null });

export const liveInstanceId = bus.instance;
export const liveChannel = (roomId: string) => `auction:${roomId}`;

export function setLocalDelivery(deliver: Deliver) {
  bus.deliver = deliver;
}

/** `source` is the socket that acted: it gets the reply instead of the event. */
export async function emitLiveEvent(roomId: string, event: LiveEvent, source?: unknown) {
  if (!appConfig.liveSocket) return;
  bus.deliver?.(roomId, event, source);
  await publish(liveChannel(roomId), JSON.stringify({ from: bus.instance, event }));
}
