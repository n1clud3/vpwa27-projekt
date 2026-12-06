import { defineBoot } from '#q-app';
import { watch } from 'vue';
import { AppVisibility, Notify } from 'quasar';
import { useAuthStore, type UserStatus } from '@/stores/auth';
import { useChannelsStore, type ChannelInvite } from '@/stores/channels';
import { useNotificationsStore } from '@/stores/notifications';
import { useTypingStore, type TypingEvent } from '@/stores/typing';
import { connectSocket, disconnectSocket, socket } from '@/api/socket';
import { listenForServiceWorkerClicks, showSystemNotification } from '@/utils/systemNotifications';

type RemovalReason = 'kicked' | 'banned' | 'revoked' | 'deleted' | 'expired';

interface ChannelRemoved {
  channelId: number;
  name: string;
  reason: RemovalReason;
  byUserId?: number; // only for 'deleted': the admin who deleted it
}

/** Same shape as MessagesController's toDto on the backend. */
interface NewMessage {
  id: number;
  channelId: number;
  content: string;
  sender: { id: number; nickName: string; name: string };
  mentionedUserIds: number[];
}

const REASON_TEXT: Record<RemovalReason, (name: string) => string> = {
  kicked: (name) => `You were kicked from #${name}`,
  banned: (name) => `You were banned from #${name}`,
  revoked: (name) => `Your access to #${name} was revoked`,
  deleted: (name) => `#${name} was deleted by its admin`,
  expired: (name) => `#${name} was removed after 30 days without new messages`,
};

export default defineBoot(({ router }) => {
  const auth = useAuthStore();
  const channels = useChannelsStore();
  const notifications = useNotificationsStore();
  const typing = useTypingStore();

  function openChannelId(): number | null {
    const id = Number((router.currentRoute.value.params as { id?: string }).id);
    return Number.isInteger(id) && id > 0 ? id : null;
  }

  function openRoute(route: string) {
    void router.push(route);
  }
  listenForServiceWorkerClicks(openRoute);

  /**
   * Pop-up alert: an in-page toast while the app is on screen, an OS notification while it is
   * in the background (falls back to the toast if OS notifications are not allowed).
   * Skipped in Do Not Disturb: the event is still saved in the notification history
   * (like Slack / Discord, you can look later), it just doesn't interrupt you.
   */
  function notifyUser(a: {
    title: string;
    body: string;
    tag: string; // same tag = replaces the previous OS notification instead of stacking
    route: string | null; // where clicking it goes (null = nowhere)
    color: string;
    icon: string;
  }) {
    if (auth.user?.status === 'dnd') return;

    if (!AppVisibility.appVisible && showSystemNotification(a, openRoute)) return;

    const route = a.route;
    Notify.create({
      message: a.title,
      caption: a.body,
      color: a.color,
      icon: a.icon,
      actions: route
        ? [{ label: 'Open', color: 'white', handler: () => openRoute(route) }]
        : [{ icon: 'close', color: 'white', round: true }],
    });
  }

  // Keeps the socket in sync with the login state: connected while logged in, closed after logout.
  watch(
    () => auth.token,
    (token) => {
      typing.$reset(); // drafts belong to the previous connection
      if (token) connectSocket(token);
      else disconnectSocket();
    },
    { immediate: true }, // also runs once at startup, for a token saved from an earlier visit
  );

  // Our status changed in another tab: update this one too.
  socket.on('status:changed', (event: { userId: number; status: UserStatus }) => {
    if (auth.user && event.userId === auth.user.id) auth.user.status = event.status;
  });

  // Back from offline: we missed every live event meanwhile, so reload the channel list
  // (new invites, channels we were removed from). The open chat and member list reload themselves.
  watch(
    () => auth.user?.status,
    (status, previous) => {
      if (previous === 'offline' && status !== 'offline') void channels.fetch();
    },
  );

  // We lost access to a channel (kick / ban / revoke / deleted): drop it, leave it if open, say why.
  socket.on('channel:removed', (event: ChannelRemoved) => {
    if (event.byUserId !== undefined && event.byUserId === auth.user?.id) return; // we deleted it ourselves

    channels.forget(event.channelId);
    typing.forgetChannel(event.channelId);
    if (openChannelId() === event.channelId) void router.push('/chat');

    const text = REASON_TEXT[event.reason](event.name);
    notifyUser({
      title: `#${event.name}`,
      body: text,
      tag: `removed-${event.channelId}`,
      route: null,
      color: 'negative',
      icon: 'block',
    });
    notifications.add({
      kind: 'removed',
      channelId: event.channelId,
      channelName: event.name,
      fromUser: null,
      content: text,
      mentionsMe: false,
    });
  });

  // Someone invited us: show the invite in the channel list right away, pop up and log it.
  socket.on('invite:new', (invite: ChannelInvite) => {
    channels.receiveInvite(invite);

    const text = `@${invite.invitedBy} invited you to #${invite.channel.name}`;
    notifyUser({
      title: 'Channel invite',
      body: text,
      tag: `invite-${invite.channel.id}`,
      route: '/chat', // invites are shown in the channel list
      color: 'teal',
      icon: 'mail',
    });
    notifications.add({
      kind: 'invite',
      channelId: invite.channel.id,
      channelName: invite.channel.name,
      fromUser: invite.invitedBy,
      content: text,
      mentionsMe: false,
    });
  });

  // Someone's unsent text changed (or they stopped typing): shown by InputBar.vue.
  socket.on('typing', (e: TypingEvent) => {
    if (e.userId === auth.user?.id) return; // our own other tabs
    typing.update(e);
  });

  /**
   * New message. Rules:
   *  - our own messages, and the "only messages addressed to me" setting, skip it entirely
   *  - app visible: no pop-up (the assignment: notify only when the app is not visible);
   *    it still goes into the history (bell badge), unless that channel is open right now
   *  - app in the background: OS notification with the sender and part of the message
   */
  socket.on('message:new', (m: NewMessage) => {
    typing.remove(m.channelId, m.sender.id); // the draft became this message

    const me = auth.user?.id;
    if (me === undefined || m.sender.id === me) return;

    const mentionsMe = m.mentionedUserIds.includes(me);
    if (notifications.mentionsOnly && !mentionsMe) return;

    const visible = AppVisibility.appVisible;
    if (visible && openChannelId() === m.channelId) return; // we are reading it right now

    const channelName = channels.byId(m.channelId)?.name ?? `channel ${m.channelId}`;
    const entry = notifications.add({
      kind: 'message',
      channelId: m.channelId,
      channelName,
      fromUser: m.sender.nickName,
      content: m.content,
      mentionsMe,
    });
    if (visible) return;
    notifyUser({
      title: `@${m.sender.nickName} in #${channelName}`,
      body: entry.content, // already shortened to a preview
      tag: `channel-${m.channelId}`,
      route: `/chat/${m.channelId}`,
      color: mentionsMe ? 'amber-9' : 'primary',
      icon: mentionsMe ? 'alternate_email' : 'chat',
    });
  });
});
