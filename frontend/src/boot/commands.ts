import { defineBoot } from '#q-app';
import { useCommandsStore } from '@/stores/commands';
import { useChannelsStore } from '@/stores/channels';
import { errorMessage } from '@/api/client';
import type { Command } from '@/types/commands';
import { useQuasar } from 'quasar';

export default defineBoot(({ router }) => {
  const commands = useCommandsStore();
  const channels = useChannelsStore();
  const $q = useQuasar();

  /** Id of the channel currently open, or null outside of a channel. */
  function currentChannelId(): number | null {
    const params = router.currentRoute.value.params as { id?: string };
    const id = Number(params.id);
    return Number.isInteger(id) && id > 0 ? id : null;
  }

  /** Shared handler for commands that take exactly one nickName inside a channel. */
  function nickCommand<T>(
    name: string,
    action: (channelId: number, nickName: string) => Promise<T>,
    success: (nickName: string, result: T) => string,
  ) {
    return (args: string[]) => {
      const channelId = currentChannelId();
      if (channelId === null) {
        $q.notify(`/${name}: open a channel first.`);
        return;
      }
      if (args.length > 1) {
        $q.notify(`/${name}: the amount of parameters exceeds possible input.`);
        return;
      }
      const nickName = args[0];
      if (!nickName) {
        $q.notify(`/${name}: nick_name is required.`);
        return;
      }

      void action(channelId, nickName)
        .then((result) => $q.notify({ type: 'positive', message: success(nickName, result) }))
        .catch((e: unknown) => $q.notify({ type: 'negative', message: errorMessage(e) }));
    };
  }

  const cmds: Command[] = [
    {
      name: 'join',
      availableOutOfChannel: true,
      description: 'Join a channel',
      params: [
        { name: 'channel_name', mandatory: true },
        { name: 'private', mandatory: false },
      ],
      callback: (args) => {
        if (args.length > 2) {
          $q.notify('/join: the amount of parameters exceeds possible input.');
          return;
        }

        const name = args[0];
        if (!name) {
          $q.notify('/join: channel_name is required.');
          return;
        }
        const isPrivate = args[1] === 'private';

        void channels
          .join(name, isPrivate)
          .then((channel) => router.push(`/chat/${channel.id}`))
          .catch((e: unknown) => $q.notify({ type: 'negative', message: errorMessage(e) }));
      },
    },
    {
      name: 'invite',
      availableOutOfChannel: false,
      description: 'Invite a user to this channel',
      params: [{ name: 'nick_name', mandatory: true }],
      callback: nickCommand(
        'invite',
        (channelId, nickName) => channels.invite(channelId, nickName),
        (nickName) => `Invited ${nickName}.`,
      ),
    },
    {
      name: 'revoke',
      availableOutOfChannel: false,
      description: 'Remove a user from this private channel',
      params: [{ name: 'nick_name', mandatory: true }],
      callback: nickCommand(
        'revoke',
        (channelId, nickName) => channels.revoke(channelId, nickName),
        (nickName) => `Removed ${nickName} from the channel.`,
      ),
    },
    {
      name: 'kick',
      availableOutOfChannel: false,
      description: 'Kick a user (admin: permanent ban)',
      params: [{ name: 'nick_name', mandatory: true }],
      callback: nickCommand(
        'kick',
        (channelId, nickName) => channels.kick(channelId, nickName),
        (nickName, { banned, votes, needed }) =>
          banned
            ? `${nickName} is now banned from this channel.`
            : `Kicked ${nickName} (${votes}/${needed} kicks to a ban).`,
      ),
    },
    {
      name: 'quit',
      availableOutOfChannel: false,
      description: 'Close this channel (admin only)',
      params: [],
      callback: (args) => {
        const channelId = currentChannelId();
        if (channelId === null) {
          $q.notify('/quit: open a channel first.');
          return;
        }
        if (args.length > 0) {
          $q.notify('/quit: the amount of parameters exceeds possible input.');
          return;
        }

        // the backend enforces this too; checking here just gives a faster answer
        const channel = channels.byId(channelId);
        if (channel && !channel.isAdmin) {
          $q.notify({ type: 'negative', message: 'Only the channel admin can close it.' });
          return;
        }
        const label = channel ? `#${channel.name}` : 'this channel';

        $q.dialog({ title: `Delete ${label}?`, cancel: true, persistent: true }).onOk(() => {
          void channels
            .remove(channelId)
            .then(async () => {
              await router.push('/chat');
              $q.notify({ type: 'positive', message: `Channel ${label} closed.` });
            })
            .catch((e: unknown) => $q.notify({ type: 'negative', message: errorMessage(e) }));
        });
      },
    },
    {
      name: 'cancel',
      availableOutOfChannel: false,
      description: 'Leave this channel (admin: deletes it)',
      params: [],
      callback: (args) => {
        const channelId = currentChannelId();
        if (channelId === null) {
          $q.notify('/cancel: open a channel first.');
          return;
        }
        if (args.length > 0) {
          $q.notify('/cancel: the amount of parameters exceeds possible input.');
          return;
        }

        const channel = channels.byId(channelId);
        const label = channel ? `#${channel.name}` : 'this channel';
        const isAdmin = channel?.isAdmin ?? false;

        $q.dialog({
          title: isAdmin ? `Delete ${label}?` : `Leave ${label}?`,
          message: isAdmin
            ? 'You are the admin, so leaving deletes the channel for everyone.'
            : 'You can rejoin later unless the channel is private.',
          cancel: true,
          persistent: true,
        }).onOk(() => {
          void channels
            .leave(channelId)
            .then(async () => {
              await router.push('/chat');
              $q.notify({
                type: 'positive',
                message: isAdmin ? `Channel ${label} closed.` : `Left ${label}.`,
              });
            })
            .catch((e: unknown) => $q.notify({ type: 'negative', message: errorMessage(e) }));
        });
      },
    },
  ];

  for (const cmd of cmds) commands.add(cmd);
});
