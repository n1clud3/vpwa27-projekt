<template>
  <!-- Status bar: who is typing in this channel. Click a nickname to watch their draft live. -->
  <div v-if="typers.length > 0" class="typing-indicator q-px-md q-py-xs text-caption text-grey-7">
    <q-icon name="more_horiz" size="xs" class="q-mr-xs" />
    <template v-for="(t, i) in shownTypers" :key="t.userId">
      <span v-if="i > 0">{{ i === shownTypers.length - 1 && extraTypers === 0 ? ' and ' : ', ' }}</span>
      <span
        class="cursor-pointer text-primary text-weight-medium"
        @click="watching = { userId: t.userId, nickName: t.nickName }"
      >
        @{{ t.nickName }}
        <q-tooltip>See what they are typing</q-tooltip>
      </span>
    </template>
    <span v-if="extraTypers > 0"> and {{ extraTypers }} more</span>
    {{ typers.length === 1 ? 'is typing…' : 'are typing…' }}
  </div>

  <!-- Live draft: every change of their unsent text shows up here -->
  <q-dialog :model-value="watching !== null" @hide="watching = null">
    <q-card v-if="watching" style="min-width: 350px; max-width: 90vw">
      <q-card-section class="row items-center q-pb-none">
        <div class="text-h6">@{{ watching.nickName }} is typing</div>
        <q-space />
        <q-btn icon="close" flat round dense v-close-popup />
      </q-card-section>
      <q-card-section>
        <message v-if="watchedTyper" :username="watching.nickName" :content="watchedTyper.draft" />
        <div v-else class="text-grey-6">@{{ watching.nickName }} is not typing right now.</div>
      </q-card-section>
    </q-card>
  </q-dialog>

  <q-list v-if="isCommand">
    <q-item v-for="command in commands.list" :key="command.name" class="command-entry">
      <span class="text-bold name">/{{ command.name }}</span>
      <span v-for="param in command.params" :key="param.name" class="param"> {{ param.name }}</span>
      <span class="desc">{{ command.description }}</span>
    </q-item>
  </q-list>

  <div v-if="hasMention && !isCommand" class="mention-preview">
    <template v-for="(part, i) in parts" :key="i">
      <span v-if="i % 2" class="mention">{{ part }}</span>
      <template v-else>{{ part }}</template>
    </template>
  </div>

  <q-input
    v-model="text"
    standout="bg-primary text-white"
    dense
    autofocus
    placeholder="Message or /command"
    :disable="disable"
    @keydown.enter.exact.prevent="submit"
  >
    <template #prepend>
      <q-icon :name="isCommand ? 'terminal' : 'chat'" />
    </template>

    <template #append>
      <q-btn round flat dense icon="send" :disable="!text.trim() || disable" @click="submit" />
    </template>
  </q-input>
</template>

<script setup lang="ts">
import { onBeforeUnmount, computed, ref, watch } from 'vue';
import { useQuasar } from 'quasar';
import { useCommandsStore } from '@/stores/commands';
import { useTypingStore } from '@/stores/typing';
import { socket } from '@/api/socket';
import Message from './Message.vue';

const $q = useQuasar();

const commands = useCommandsStore();

// channelId: the open channel (null/undefined outside a channel = no typing indicator)
const props = defineProps<{ disable?: boolean; channelId?: number | null }>();

const emit = defineEmits<{
  (e: 'send', message: string): void;
  (e: 'command', name: string, args: string[]): void;
}>();

const text = ref('');
const isCommand = computed(() => text.value.startsWith('/'));

const parts = computed(() => text.value.split(/(@[\w-]+)/));
const hasMention = computed(() => parts.value.length > 1);

function submit() {
  const value = text.value.trim();
  if (!value) return;

  if (value.startsWith('/')) {
    const [name = '', ...args] = value.slice(1).split(/\s+/);
    // emit('command', name.toLowerCase(), args);
    const command = commands.byName[name];
    if (!command) {
      $q.notify({ type: 'negative', message: `Unknown command: /${name}` });
      return; // keep the text so the user can fix the typo
    }
    command.callback(args);
  } else {
    emit('send', value);
  }
  text.value = '';
  flushDraft(); // others stop seeing "is typing" right away
}

// ---- other members typing in this channel ----

const typing = useTypingStore();
const MAX_SHOWN = 3;

const typers = computed(() => (props.channelId ? typing.inChannel(props.channelId) : []));
const shownTypers = computed(() => typers.value.slice(0, MAX_SHOWN));
const extraTypers = computed(() => typers.value.length - shownTypers.value.length);

// whose draft is open in the dialog (kept after they stop, to say so)
const watching = ref<{ userId: number; nickName: string } | null>(null);
const watchedTyper = computed(() => typers.value.find((t) => t.userId === watching.value?.userId));

// ---- our own draft, sent to the other members (backend: 'typing' in start/ws.ts) ----

const SEND_EVERY_MS = 150; // at most ~7 updates a second while typing
let sendTimer: ReturnType<typeof setTimeout> | undefined;
let sentChannel: number | null = null; // where the last draft went
let sentDraft = ''; // what it was ('' = not typing)

function sendTyping(channelId: number, draft: string) {
  // not queued while disconnected: an old draft must not arrive after a reconnect
  if (socket.connected) socket.emit('typing', { channelId, draft });
}

/** Commands and blank text are not shown to others. */
function currentDraft() {
  return isCommand.value || !text.value.trim() ? '' : text.value;
}

/** Sends the draft now if it changed (and clears it in the channel we just left). */
function flushDraft() {
  clearTimeout(sendTimer);
  sendTimer = undefined;

  const channelId = props.channelId ?? null;
  const draft = channelId !== null ? currentDraft() : '';

  let previous = sentDraft;
  if (sentChannel !== channelId) {
    if (sentChannel !== null && sentDraft) sendTyping(sentChannel, '');
    previous = '';
  }
  if (channelId !== null && draft !== previous) sendTyping(channelId, draft);

  sentChannel = channelId;
  sentDraft = draft;
}

watch(text, () => {
  sendTimer ??= setTimeout(flushDraft, SEND_EVERY_MS);
});

watch(
  () => props.channelId,
  () => {
    watching.value = null;
    flushDraft();
  },
);

onBeforeUnmount(() => {
  clearTimeout(sendTimer);
  if (sentChannel !== null && sentDraft) sendTyping(sentChannel, '');
});
</script>

<style lang="scss" scoped>
.command-entry {
  display: flex;
  flex-wrap: wrap;
  flex-direction: row;
  justify-content: start;
  gap: 0.5rem;

  font-family: 'Roboto Mono', monospace;

  .param,
  .name,
  .desc {
    padding: 5px 10px;
  }

  .param {
    background-color: rgba(0, 0, 0, 0.2);
  }
}

.mention-preview {
  padding: 4px 12px;
  font-size: 0.85rem;
  white-space: pre-wrap;
  word-break: break-word;
  opacity: 0.9;

  .mention {
    color: var(--q-primary);
    background-color: rgba(25, 118, 210, 0.15);
    border-radius: 4px;
    padding: 0 3px;
    font-weight: 500;
  }
}
</style>
