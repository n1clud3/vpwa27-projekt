import { defineStore } from 'pinia';
import { ref } from 'vue';

/** Same shape as the 'typing' event from the backend (start/ws.ts). */
export interface TypingEvent {
  channelId: number;
  userId: number;
  nickName: string;
  draft: string; // empty = stopped typing
}

export interface Typer {
  userId: number;
  nickName: string;
  draft: string;
}

/** No change for this long = no longer "typing" (they paused, or the stop event got lost). */
const IDLE_MS = 8000;

/**
 * Who is typing in which channel, with their unsent text.
 * Filled by boot/socket.ts from 'typing' events; shown by InputBar.vue.
 */
export const useTypingStore = defineStore('typing', () => {
  // channelId -> userId -> typer
  const byChannel = ref<Record<number, Record<number, Typer>>>({});
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  function remove(channelId: number, userId: number) {
    const key = `${channelId}:${userId}`;
    clearTimeout(timers.get(key));
    timers.delete(key);

    const channel = byChannel.value[channelId];
    if (!channel) return;
    delete channel[userId];
    if (Object.keys(channel).length === 0) delete byChannel.value[channelId];
  }

  function update(e: TypingEvent) {
    if (!e.draft) {
      remove(e.channelId, e.userId);
      return;
    }

    const channel = (byChannel.value[e.channelId] ??= {});
    channel[e.userId] = { userId: e.userId, nickName: e.nickName, draft: e.draft };

    const key = `${e.channelId}:${e.userId}`;
    clearTimeout(timers.get(key));
    timers.set(
      key,
      setTimeout(() => remove(e.channelId, e.userId), IDLE_MS),
    );
  }

  function inChannel(channelId: number): Typer[] {
    return Object.values(byChannel.value[channelId] ?? {});
  }

  function forgetChannel(channelId: number) {
    for (const t of inChannel(channelId)) remove(channelId, t.userId);
  }

  function $reset() {
    for (const t of timers.values()) clearTimeout(t);
    timers.clear();
    byChannel.value = {};
  }

  return { byChannel, update, remove, inChannel, forgetChannel, $reset };
});
