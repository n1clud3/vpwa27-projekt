<template>
  <q-page padding class="page" :style-fn="pageHeight">
    <div class="text-subtitle2 text-grey-7 text-lowercase">
      #{{ channelMeta !== undefined ? channelMeta.name : 'Unknown chat' }}
    </div>

    <div ref="scroller" class="messages scroll">
      <q-infinite-scroll :key="`${channelId}-${reloadCount}`" reverse :offset="150" @load="onLoad">
        <template #loading>
          <div class="row justify-center q-my-md">
            <q-spinner color="primary" size="32px" />
          </div>
        </template>

        <message
          v-for="msg in messages"
          :key="msg.id"
          :username="msg.username"
          :content="msg.content"
          :timestamp="msg.timestamp"
          :highlighted="msg.mentionsMe"
        />
      </q-infinite-scroll>
    </div>

    <input-bar
      class="input-bar"
      :channel-id="channelId"
      @send="sendMessage"
      @command="onCommand"
    />
  </q-page>
</template>

<script setup lang="ts">
import { useAuthStore } from '@/stores/auth';
import InputBar from '@/components/InputBar.vue';
import Message from '@/components/Message.vue';
import { api, ApiError, errorMessage } from '@/api/client';
import { useQuasar } from 'quasar';
import { useRoute, useRouter } from 'vue-router';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useChannelsStore } from '@/stores/channels';
import { socket } from '@/api/socket';

const auth = useAuthStore();
const $q = useQuasar();
const router = useRouter();
const route = useRoute('/chat/[id]');
const channels = useChannelsStore();

interface ApiMessage {
  id: number;
  channelId: number;
  content: string;
  createdAt: string;
  sender: { id: number; nickName: string; name: string };
  mentionedUserIds: number[];
}

interface MessageData {
  id: number;
  username: string;
  content: string;
  timestamp: string;
  mentionsMe: boolean;
}

function toMessageData(m: ApiMessage): MessageData {
  return {
    id: m.id,
    username: m.sender.name,
    content: m.content,
    timestamp: m.createdAt,
    mentionsMe: auth.user !== null && m.mentionedUserIds.includes(auth.user.id),
  };
}

const PAGE_SIZE = 30;

const channelId = computed(() => Number(route.params.id));
const channelMeta = computed(() => channels.byId(channelId.value));

const messages = ref<MessageData[]>([]); // oldest -> newest
const scroller = ref<HTMLElement | null>(null);

// Bumped on every chat switch, so responses that belong to a previous visit are dropped.
let generation = 0;

// Reset when switching chats
watch(
  () => route.params.id,
  () => {
    generation++;
    messages.value = [];
  },
);

// Back from offline: we missed the live messages meanwhile, so load the chat again from scratch.
// Changing reloadCount changes the infinite scroll's key, so Vue recreates it and it loads again.
const reloadCount = ref(0);
watch(
  () => auth.user?.status,
  (status, previous) => {
    if (previous === 'offline' && status !== 'offline') {
      generation++;
      messages.value = [];
      reloadCount.value++;
    }
  },
);

async function onLoad(index: number, done: (stop?: boolean) => void) {
  const gen = generation;
  const id = channelId.value;
  const oldest = messages.value[0]?.id;
  const query =
    oldest !== undefined ? `?limit=${PAGE_SIZE}&before=${oldest}` : `?limit=${PAGE_SIZE}`;

  try {
    const res = await api<{ data: { messages: ApiMessage[]; hasMore: boolean } }>(
      `/channels/${id}/messages${query}`,
    );
    if (gen !== generation) return; // the user switched chat while we were loading

    // prepend older messages (skipping any that already arrived live over the socket)
    const known = new Set(messages.value.map((m) => m.id));
    const older = res.data.messages.filter((m) => !known.has(m.id)).map(toMessageData);
    messages.value.unshift(...older);

    if (index === 1) {
      // first load: jump to the newest message
      await nextTick();
      scrollToBottom();
    }

    done(!res.data.hasMore); // stop once we've reached the start of the history
  } catch (e) {
    if (gen !== generation) return;
    if (e instanceof ApiError && (e.status === 403 || e.status === 404)) {
      done(true);
      // 403: the backend says why (e.g. "You are banned from #name"); 404: the channel is gone
      const reason = e.status === 403 ? errorMessage(e) : 'This channel no longer exists';
      $q.notify({ type: 'negative', message: reason });
      await router.push('/chat');
    } else {
      // Transient failure: wait a moment, then let the infinite scroll try again
      $q.notify({ type: 'negative', message: errorMessage(e) });
      setTimeout(() => {
        if (gen === generation) done();
      }, 3000);
    }
  }
}

function pageHeight(offset: number) {
  return { height: offset ? `calc(100vh - ${offset}px)` : '100vh' };
}

function scrollToBottom() {
  const el = scroller.value;
  if (el) el.scrollTop = el.scrollHeight;
}

function isNearBottom() {
  const el = scroller.value;
  return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 150;
}

/**
 * Appends a new message unless it is already in the list. The sender gets each of their
 * messages twice (POST response + socket event, in either order); this keeps just one.
 */
async function appendMessage(m: ApiMessage, forceScroll: boolean) {
  if (messages.value.some((x) => x.id === m.id)) return;
  const follow = forceScroll || isNearBottom(); // don't yank the view while reading history
  messages.value.push(toMessageData(m));
  if (follow) {
    await nextTick();
    scrollToBottom();
  }
}

async function sendMessage(content: string) {
  try {
    const res = await api<{ data: ApiMessage }>(`/channels/${channelId.value}/messages`, {
      method: 'POST',
      body: { content },
    });
    await appendMessage(res.data, true);
  } catch (e) {
    $q.notify({ type: 'negative', message: errorMessage(e) });
  }
}

// Live messages from other members (sent by the backend in MessagesController.store)
function onSocketMessage(m: ApiMessage) {
  if (m.channelId !== channelId.value) return; // another channel; not shown here (yet)
  void appendMessage(m, false);
}
onMounted(() => socket.on('message:new', onSocketMessage));
onBeforeUnmount(() => socket.off('message:new', onSocketMessage));

// Placeholder until point 4 (commands) is implemented
function onCommand(name: string) {
  $q.notify({ type: 'info', message: `/${name} is not implemented yet` });
}
</script>

<style lang="css" scoped>
.page {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.messages {
  flex: 1 1 0;
  min-height: 0;
  overflow-y: auto;
}

.input-bar {
  flex-shrink: 0;
}
</style>
