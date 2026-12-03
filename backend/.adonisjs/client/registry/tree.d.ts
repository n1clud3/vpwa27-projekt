/* eslint-disable prettier/prettier */
import type { routes } from './index.ts'

export interface ApiDefinition {
  auth: {
    newAccount: {
      store: typeof routes['auth.new_account.store']
    }
    accessTokens: {
      store: typeof routes['auth.access_tokens.store']
    }
  }
  profile: {
    profile: {
      show: typeof routes['profile.profile.show']
      updateStatus: typeof routes['profile.profile.update_status']
    }
    accessTokens: {
      destroy: typeof routes['profile.access_tokens.destroy']
    }
  }
  channels: {
    channels: {
      index: typeof routes['channels.channels.index']
      create: typeof routes['channels.channels.create']
      destroy: typeof routes['channels.channels.destroy']
      leave: typeof routes['channels.channels.leave']
      acceptInvite: typeof routes['channels.channels.accept_invite']
      declineInvite: typeof routes['channels.channels.decline_invite']
      join: typeof routes['channels.channels.join']
      invite: typeof routes['channels.channels.invite']
      revoke: typeof routes['channels.channels.revoke']
      kick: typeof routes['channels.channels.kick']
      members: typeof routes['channels.channels.members']
    }
    messages: {
      index: typeof routes['channels.messages.index']
      store: typeof routes['channels.messages.store']
    }
  }
}
