<template>
  <q-scroll-area class="fit">
    <div class="q-pa-md">
      <div class="text-subtitle2 text-grey-7 text-uppercase q-mb-sm">
        Members<span v-if="channelId !== null"> ({{ members.length }})</span>
      </div>

      <div v-if="channelId === null" class="text-caption text-grey-6">
        Open a channel to see its members.
      </div>

      <q-list v-else>
        <q-item v-for="member in members" :key="member.id">
          <q-item-section avatar>
            <q-avatar size="36px" color="grey-3" text-color="grey-8">
              <q-icon name="person_outline" />
              <q-badge
                floating
                rounded
                :color="statusColor(statusOf(member))"
                style="top: 24px; right: -2px"
              />
            </q-avatar>
          </q-item-section>

          <q-item-section>
            <q-item-label class="text-weight-medium">
              {{ member.name }}
              <span v-if="member.id === authStore.user?.id" class="text-caption text-grey-6">
                (You)
              </span>
            </q-item-label>
            <q-item-label caption>@{{ member.nickName }}</q-item-label>
          </q-item-section>

          <q-item-section v-if="member.isAdmin" side>
            <q-icon name="star" color="amber" size="xs">
              <q-tooltip>Channel admin</q-tooltip>
            </q-icon>
          </q-item-section>
        </q-item>
      </q-list>
    </div>
  </q-scroll-area>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '@/api/client';
import { socket } from '@/api/socket';
import { useAuthStore, type UserStatus } from '@/stores/auth';

interface Member {
  id: number;
  nickName: string;
  name: string;
  status: UserStatus;
  isAdmin: boolean;
}

const authStore = useAuthStore();
const route = useRoute();
const members = ref<Member[]>([]);

/** Id of the open channel, or null on /chat (no channel open). */
const channelId = computed(() => {
  const id = Number((route.params as { id?: string }).id);
  return Number.isInteger(id) && id > 0 ? id : null;
});

// Bumped on every load, so an older response can't overwrite a newer one
let generation = 0;

async function loadMembers() {
  const gen = ++generation;
  const id = channelId.value;
  if (id === null) {
    members.value = [];
    return;
  }
  try {
    const res = await api<{ data: { members: Member[] } }>(`/channels/${id}/members`);
    if (gen === generation) members.value = res.data.members;
  } catch {
    if (gen === generation) members.value = []; // e.g. not a member (anymore)
  }
}

// reload when switching channels (and once at start)
watch(channelId, loadMembers, { immediate: true });

// live: the backend sends this after join / leave / invite accept / revoke / kick
function onMembersChanged(payload: { channelId: number }) {
  if (payload.channelId === channelId.value) void loadMembers();
}
// live: a member changed their status (ProfileController.updateStatus)
function onStatusChanged(payload: { userId: number; status: UserStatus }) {
  const member = members.value.find((m) => m.id === payload.userId);
  if (member) member.status = payload.status;
}

onMounted(() => {
  socket.on('members:changed', onMembersChanged);
  socket.on('status:changed', onStatusChanged);
});
onBeforeUnmount(() => {
  socket.off('members:changed', onMembersChanged);
  socket.off('status:changed', onStatusChanged);
});

// while offline we got no live updates, so reload the list when we come back
watch(
  () => authStore.user?.status,
  (status, previous) => {
    if (previous === 'offline' && status !== 'offline') void loadMembers();
  },
);

/** Own status from the auth store (updates instantly); others from the server. */
function statusOf(member: Member): UserStatus {
  const me = authStore.user;
  return me && member.id === me.id ? me.status : member.status;
}

function statusColor(status: UserStatus) {
  switch (status) {
    case 'online':
      return 'positive'; // green
    case 'dnd':
      return 'negative'; // red
    case 'offline':
      return 'grey-5';
  }
}
</script>
