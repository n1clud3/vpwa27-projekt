/** One entry in the notification history (pages/chat/notifications.vue). */
export interface Notification {
  id: string; // unique key for the list
  kind: 'message' | 'removed' | 'invite'; // new message, lost access, or invited to a channel
  channelId: number;
  channelName: string; // saved now: the channel may be deleted later
  fromUser: string | null; // sender's / inviter's nickName (null for 'removed')
  content: string; // (part of) the message, or the reason text
  mentionsMe: boolean;
  timestamp: string; // ISO date
  read: boolean; // false = new (bold in the history) until the history page is opened
  silent: boolean; // arrived in Do Not Disturb: in the history, but not counted on the bell
}
