<template>
  <q-page padding class="page">
    <div class="row items-center q-mb-sm">
      <div class="text-subtitle2 text-grey-7">Recent notifications</div>
      <q-space />
      <q-btn
        v-if="notifications.list.length > 0"
        flat
        dense
        size="sm"
        icon="delete_sweep"
        label="Clear"
        @click="notifications.clear()"
      />
    </div>

    <q-toggle
      v-model="notifications.mentionsOnly"
      dense
      class="q-mb-sm"
      label="Only notify me about messages addressed to me (@mentions)"
    />

    <q-banner v-if="systemPermission === 'default'" dense rounded class="bg-blue-1 q-mb-sm">
      <template #avatar><q-icon name="notifications_active" color="primary" /></template>
      Get notified about new messages while Hejju is in the background.
      <template #action>
        <q-btn flat dense color="primary" label="Enable" @click="requestSystemPermission()" />
      </template>
    </q-banner>
    <q-banner v-else-if="systemPermission === 'denied'" dense rounded class="bg-grey-2 q-mb-sm">
      <template #avatar><q-icon name="notifications_off" color="grey-7" /></template>
      Desktop notifications are blocked. Allow them in your browser's site settings to get notified
      while Hejju is in the background.
    </q-banner>

    <div v-if="notifications.list.length === 0" class="text-grey-6 q-mt-lg text-center">
      No notifications yet.
    </div>

    <q-list v-else separator>
      <q-item
        v-for="n in notifications.list"
        :key="n.id"
        :clickable="canOpen(n)"
        v-ripple="canOpen(n)"
        :class="{ 'bg-amber-1': n.mentionsMe, unread: newIds.has(n.id) }"
        @click="open(n)"
      >
        <q-item-section avatar>
          <q-icon :name="icon(n).name" :color="icon(n).color" />
        </q-item-section>

        <q-item-section>
          <q-item-label class="text-subtitle2 text-grey-8">
            <template v-if="n.kind === 'message'">From @{{ n.fromUser }} in </template>
            #{{ n.channelName }}
          </q-item-label>
          <q-item-label class="content">{{ n.content }}</q-item-label>
        </q-item-section>

        <q-item-section side top>
          <q-item-label caption>{{ formatTime(n.timestamp) }}</q-item-label>
        </q-item-section>
      </q-item>
    </q-list>
  </q-page>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { date } from 'quasar';
import { useChannelsStore } from '@/stores/channels';
import { useNotificationsStore } from '@/stores/notifications';
import type { Notification } from '@/types/notifications';
import { requestSystemPermission, systemPermission } from '@/utils/systemNotifications';

const router = useRouter();
const channels = useChannelsStore();
const notifications = useNotificationsStore();

// Having the page open counts as seeing them (clears the badge on the bell).
// The ids that were unread are remembered first, so they stay bold while the page is open.
const newIds = ref(new Set<string>());

function markSeen() {
  for (const n of notifications.list) if (!n.read) newIds.value.add(n.id);
  notifications.markAllRead();
}

onMounted(markSeen);
// entries that arrive while the page is open (new ones are added at the top) are seen right away
watch(() => notifications.list[0]?.id, markSeen);

function icon(n: Notification) {
  if (n.kind === 'removed') return { name: 'block', color: 'negative' };
  if (n.kind === 'invite') return { name: 'mail', color: 'teal' };
  if (n.mentionsMe) return { name: 'alternate_email', color: 'amber-9' };
  return { name: 'chat', color: 'primary' };
}

/** Only messages in channels we are still a member of can be opened. */
function canOpen(n: Notification) {
  return n.kind === 'message' && channels.byId(n.channelId) !== undefined;
}

function open(n: Notification) {
  if (canOpen(n)) void router.push(`/chat/${n.channelId}`);
}

function formatTime(iso: string) {
  const d = new Date(iso);
  const today = date.formatDate(new Date(), 'YYYY-MM-DD') === date.formatDate(d, 'YYYY-MM-DD');
  return date.formatDate(d, today ? 'HH:mm' : 'D.M. HH:mm');
}
</script>

<style lang="scss" scoped>
.content {
  white-space: pre-wrap;
  word-break: break-word;
}
.unread .text-subtitle2 {
  font-weight: 700;
}
</style>
