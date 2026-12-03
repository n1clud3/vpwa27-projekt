import { defineBoot } from '#q-app';
import { useCommandsStore } from '@/stores/commands';
import { useChannelsStore } from '@/stores/channels';
import { useUiStore } from '@/stores/ui';
import { errorMessage } from '@/api/client';
import type { Command } from '@/types/commands';
import { Notify, Dialog } from 'quasar';

export default defineBoot(({ router }) => {
  const commands = useCommandsStore();
  const channels = useChannelsStore();
  const ui = useUiStore();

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
        Notify.create(`/${name}: open a channel first.`);
        return;
      }
      if (args.length > 1) {
        Notify.create(`/${name}: the amount of parameters exceeds possible input.`);
        return;
      }
      // accept both "nick" and "@nick" (people type @ out of habit; nicknames can't contain it)
      const nickName = args[0]?.replace(/^@/, '');
      if (!nickName) {
        Notify.create(`/${name}: nick_name is required.`);
        return;
      }

      void action(channelId, nickName)
        .then((result) => Notify.create({ type: 'positive', message: success(nickName, result) }))
        .catch((e: unknown) => Notify.create({ type: 'negative', message: errorMessage(e) }));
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
          Notify.create('/join: the amount of parameters exceeds possible input.');
          return;
        }

        const name = args[0];
        if (!name) {
          Notify.create('/join: channel_name is required.');
          return;
        }
        const isPrivate = args[1] === 'private';

        void channels
          .join(name, isPrivate)
          .then((channel) => router.push(`/chat/${channel.id}`))
          .catch((e: unknown) => Notify.create({ type: 'negative', message: errorMessage(e) }));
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
      name: 'list',
      availableOutOfChannel: false,
      description: 'Show the members of this channel',
      params: [],
      callback: (args) => {
        if (currentChannelId() === null) {
          Notify.create('/list: open a channel first.');
          return;
        }
        if (args.length > 0) {
          Notify.create('/list: the amount of parameters exceeds possible input.');
          return;
        }
        // UserList.vue in that drawer loads the members and keeps them live
        ui.membersPanelOpen = true;
      },
    },
    {
      name: 'quit',
      availableOutOfChannel: false,
      description: 'Close this channel (admin only)',
      params: [],
      callback: (args) => {
        const channelId = currentChannelId();
        if (channelId === null) {
          Notify.create('/quit: open a channel first.');
          return;
        }
        if (args.length > 0) {
          Notify.create('/quit: the amount of parameters exceeds possible input.');
          return;
        }

        // the backend enforces this too; checking here just gives a faster answer
        const channel = channels.byId(channelId);
        if (channel && !channel.isAdmin) {
          Notify.create({ type: 'negative', message: 'Only the channel admin can close it.' });
          return;
        }
        const label = channel ? `#${channel.name}` : 'this channel';

        Dialog.create({ title: `Delete ${label}?`, cancel: true, persistent: true }).onOk(() => {
          void channels
            .remove(channelId)
            .then(async () => {
              await router.push('/chat');
              Notify.create({ type: 'positive', message: `Channel ${label} closed.` });
            })
            .catch((e: unknown) => Notify.create({ type: 'negative', message: errorMessage(e) }));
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
          Notify.create('/cancel: open a channel first.');
          return;
        }
        if (args.length > 0) {
          Notify.create('/cancel: the amount of parameters exceeds possible input.');
          return;
        }

        const channel = channels.byId(channelId);
        const label = channel ? `#${channel.name}` : 'this channel';
        const isAdmin = channel?.isAdmin ?? false;

        Dialog.create({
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
              Notify.create({
                type: 'positive',
                message: isAdmin ? `Channel ${label} closed.` : `Left ${label}.`,
              });
            })
            .catch((e: unknown) => Notify.create({ type: 'negative', message: errorMessage(e) }));
        });
      },
    },
  ];

  for (const cmd of cmds) commands.add(cmd);
});
