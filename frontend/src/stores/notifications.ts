import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import type { Notification } from '@/types/notifications';
import { useAuthStore } from '@/stores/auth';

const MAX_ENTRIES = 100;
const PREVIEW_LENGTH = 140; // "part of the message"

/**
 * Notification history. Kept in localStorage per user, so it survives a reload;
 * it lives only in this browser (not on the server).
 * Entries are added by boot/socket.ts when socket events arrive.
 */
export const useNotificationsStore = defineStore('notifications', () => {
  const auth = useAuthStore();
  const list = ref<Notification[]>([]); // newest first
  // setting: notify only about messages addressed to me (@nickname); saved per user in this browser
  const mentionsOnly = ref(false);

  // the number on the bell: new entries, except the ones that arrived in Do Not Disturb
  const unreadCount = computed(() => list.value.filter((n) => !n.read && !n.silent).length);

  const storageKey = (userId: number) => `hejju_notifications_${userId}`;
  const mentionsOnlyKey = (userId: number) => `hejju_notify_mentions_only_${userId}`;

  // load the logged-in user's history (and empty it on logout / user switch)
  watch(
    () => auth.user?.id,
    (userId) => {
      list.value = [];
      mentionsOnly.value = false;
      if (userId === undefined) return;
      mentionsOnly.value = localStorage.getItem(mentionsOnlyKey(userId)) === 'true';
      try {
        const saved = localStorage.getItem(storageKey(userId));
        if (saved) list.value = JSON.parse(saved) as Notification[];
      } catch {
        // unreadable storage: start with an empty history
      }
    },
    { immediate: true },
  );

  // save after every change
  watch(
    list,
    (value) => {
      const userId = auth.user?.id;
      if (userId === undefined) return;
      try {
        localStorage.setItem(storageKey(userId), JSON.stringify(value));
      } catch {
        // storage full or blocked: keep it in memory only
      }
    },
    { deep: true },
  );

  watch(mentionsOnly, (value) => {
    const userId = auth.user?.id;
    if (userId !== undefined) localStorage.setItem(mentionsOnlyKey(userId), String(value));
  });

  function add(entry: Omit<Notification, 'id' | 'read' | 'silent' | 'timestamp'>) {
    const content =
      entry.content.length > PREVIEW_LENGTH
        ? `${entry.content.slice(0, PREVIEW_LENGTH)}…`
        : entry.content;

    const created: Notification = {
      ...entry,
      content,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      timestamp: new Date().toISOString(),
      read: false,
      silent: auth.user?.status === 'dnd',
    };
    list.value.unshift(created);
    if (list.value.length > MAX_ENTRIES) list.value.length = MAX_ENTRIES;
    return created;
  }

  function markAllRead() {
    for (const n of list.value) n.read = true;
  }

  function clear() {
    list.value = [];
  }

  return { list, mentionsOnly, unreadCount, add, markAllRead, clear };
});
