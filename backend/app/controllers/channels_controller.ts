import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import Channel from '#models/channel'
import ChannelMember from '#models/channel_member'
import Invite from '#models/invite'
import Ban from '#models/ban'
import Kick from '#models/kick'
import User from '#models/user'
import {
  channelUserValidator,
  createChannelValidator,
  joinChannelValidator,
} from '#validators/channel'
import {
  closeChannelRoom,
  emitToChannel,
  emitToUser,
  joinChannelRoom,
  leaveChannelRoom,
} from '#services/ws'
import { deleteInactiveChannels } from '#services/channel_cleanup'

/** Kicks from different members needed to ban a user from a public channel. */
const KICKS_TO_BAN = 3

function findUserByNick(nickName: string) {
  return User.query().whereRaw('lower(nick_name) = ?', [nickName.toLowerCase()]).first()
}

function isMember(channelId: number, userId: number) {
  return ChannelMember.query().where('channel_id', channelId).where('user_id', userId).first()
}

/** Tells everyone in the channel that its member list changed, so they reload it. */
function membersChanged(channelId: number) {
  emitToChannel(channelId, 'members:changed', { channelId })
}

// 'expired' is sent by deleteInactiveChannels (services/channel_cleanup.ts)
type RemovalReason = 'kicked' | 'banned' | 'revoked' | 'deleted'

/** Tells one user they lost access to a channel, and why (shown as a notification). */
function channelRemovedFor(userId: number, channel: Channel, reason: RemovalReason) {
  emitToUser(userId, 'channel:removed', { channelId: channel.id, name: channel.name, reason })
}

/**
 * Tells every member the channel was deleted. Sent before the room is closed;
 * byUserId lets the admin who deleted it skip the notification.
 */
function channelDeleted(channel: Channel, byUserId: number) {
  emitToChannel(channel.id, 'channel:removed', {
    channelId: channel.id,
    name: channel.name,
    reason: 'deleted' satisfies RemovalReason,
    byUserId,
  })
}

function toDto(channel: Channel, userId: number) {
  return {
    id: channel.id,
    name: channel.name,
    isPrivate: channel.isPrivate,
    isAdmin: channel.adminId === userId,
    lastActivity: channel.lastActivity,
  }
}

export default class ChannelsController {
  /** Get channels */
  async index({ auth, serialize }: HttpContext) {
    const user = auth.getUserOrFail()
    await deleteInactiveChannels()

    const channels = await user
      .related('channels')
      .query()
      .orderBy('channels.last_activity', 'desc')

    const invites = await Invite.query()
      .where('invited_user_id', user.id)
      .where('status', 'pending')
      .preload('channel')
      .preload('inviter')

    return serialize({
      channels: channels.map((c) => toDto(c, user.id)),
      invites: invites.map((i) => ({
        id: i.id,
        channel: toDto(i.channel, user.id),
        invitedBy: i.inviter.nickName,
      })),
    })
  }

  /** GET /channels/:id/members (members only; the admin first, then by nickname) */
  async members({ auth, params, response, serialize }: HttpContext) {
    const user = auth.getUserOrFail()
    const channel = await Channel.findOrFail(params.id)
    if (!(await isMember(channel.id, user.id))) {
      return response.forbidden({ errors: [{ message: 'You are not a member of this channel' }] })
    }

    const members = await User.query()
      .whereIn('id', db.from('channel_members').select('user_id').where('channel_id', channel.id))
      .orderBy('nick_name')

    // wrapped in an object: serialize() puts only objects under { data: ... }, arrays are sent bare
    return serialize({
      members: members
        .map((m) => ({
          id: m.id,
          nickName: m.nickName,
          name: `${m.firstName} ${m.lastName}`,
          status: m.status,
          isAdmin: m.id === channel.adminId,
        }))
        .sort((a, b) => Number(b.isAdmin) - Number(a.isAdmin)),
    })
  }

  async create({ auth, request, serialize }: HttpContext) {
    const user = auth.getUserOrFail()
    await deleteInactiveChannels() // before the unique-name check, so an expired name is free
    const { name, isPrivate } = await request.validateUsing(createChannelValidator)

    const channel = await db.transaction(async (trx) => {
      const c = await Channel.create(
        { name, isPrivate: isPrivate ?? false, adminId: user.id },
        { client: trx }
      )
      await ChannelMember.create({ channelId: c.id, userId: user.id }, { client: trx })
      return c
    })

    joinChannelRoom(user.id, channel.id)
    await channel.refresh()
    return serialize(toDto(channel, user.id))
  }

  async leave({ auth, params, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const channel = await Channel.findOrFail(params.id)
    const membership = await isMember(channel.id, user.id)
    if (!membership) {
      return response.notFound({ errors: [{ message: 'You are not a member of this channel' }] })
    }

    if (channel.adminId === user.id) {
      await channel.delete()
      channelDeleted(channel, user.id)
      closeChannelRoom(channel.id)
    } else {
      await membership.delete()
      leaveChannelRoom(user.id, channel.id)
      membersChanged(channel.id)
    }

    return response.noContent()
  }

  /** Remove a channel */
  async destroy({ auth, params, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const channel = await Channel.findOrFail(params.id)
    if (channel.adminId !== user.id) {
      return response.forbidden({ errors: [{ message: 'Only the channel admin can delete it' }] })
    }
    await channel.delete()
    channelDeleted(channel, user.id)
    closeChannelRoom(channel.id)
    return response.noContent()
  }

  async acceptInvite({ auth, params, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const invite = await Invite.query()
      .where('id', params.id)
      .where('invited_user_id', user.id)
      .where('status', 'pending')
      .firstOrFail()

    const banned = await Ban.query()
      .where('channel_id', invite.channelId)
      .where('banned_user_id', user.id)
      .first()
    if (banned) {
      return response.forbidden({ errors: [{ message: 'You are banned from this channel' }] })
    }

    await db.transaction(async (trx) => {
      invite.useTransaction(trx)
      invite.status = 'accepted'
      await invite.save()
      await ChannelMember.firstOrCreate(
        { channelId: invite.channelId, userId: user.id },
        {},
        { client: trx }
      )
    })
    joinChannelRoom(user.id, invite.channelId)
    membersChanged(invite.channelId)
    return response.noContent()
  }

  async declineInvite({ auth, params, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const invite = await Invite.query()
      .where('id', params.id)
      .where('invited_user_id', user.id)
      .where('status', 'pending')
      .firstOrFail()
    invite.status = 'declined'
    await invite.save()
    return response.noContent()
  }

  async join({ auth, request, response, serialize }: HttpContext) {
    const user = auth.getUserOrFail()
    const { name, isPrivate } = await request.validateUsing(joinChannelValidator)
    await deleteInactiveChannels() // an expired channel's name gets a fresh channel

    const channel = await Channel.query().whereRaw('lower(name) = ?', [name.toLowerCase()]).first()

    // channel doesn't exist -> create it, caller becomes admin
    if (!channel) {
      const created = await db.transaction(async (trx) => {
        const c = await Channel.create(
          { name, isPrivate: isPrivate ?? false, adminId: user.id },
          { client: trx }
        )
        await ChannelMember.create({ channelId: c.id, userId: user.id }, { client: trx })
        return c
      })
      joinChannelRoom(user.id, created.id)
      await created.refresh()
      return response.status(201).send(await serialize(toDto(created, user.id)))
    }

    // already a member -> idempotent
    const existing = await ChannelMember.query()
      .where('channel_id', channel.id)
      .where('user_id', user.id)
      .first()
    if (existing) return serialize(toDto(channel, user.id))

    const banned = await Ban.query()
      .where('channel_id', channel.id)
      .where('banned_user_id', user.id)
      .first()
    if (banned) {
      return response.forbidden({ errors: [{ message: 'You are banned from this channel' }] })
    }

    // a pending invite counts as accepted when the user /joins the channel
    const pendingInvite = await Invite.query()
      .where('channel_id', channel.id)
      .where('invited_user_id', user.id)
      .where('status', 'pending')
      .first()

    if (channel.isPrivate && !pendingInvite) {
      return response.forbidden({
        errors: [{ message: 'This channel is private, you need an invite' }],
      })
    }

    await db.transaction(async (trx) => {
      if (pendingInvite) {
        pendingInvite.useTransaction(trx)
        pendingInvite.status = 'accepted'
        await pendingInvite.save()
      }
      await ChannelMember.create({ channelId: channel.id, userId: user.id }, { client: trx })
    })
    joinChannelRoom(user.id, channel.id)
    membersChanged(channel.id)
    return serialize(toDto(channel, user.id))
  }

  async invite({ auth, params, request, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const { nickName } = await request.validateUsing(channelUserValidator)
    const channel = await Channel.findOrFail(params.id)

    if (!(await isMember(channel.id, user.id))) {
      return response.forbidden({ errors: [{ message: 'You are not a member of this channel' }] })
    }
    const isAdmin = channel.adminId === user.id
    if (channel.isPrivate && !isAdmin) {
      return response.forbidden({
        errors: [{ message: 'Only the channel admin can invite to a private channel' }],
      })
    }

    const target = await findUserByNick(nickName)
    if (!target) {
      return response.notFound({ errors: [{ message: `User ${nickName} does not exist` }] })
    }
    if (await isMember(channel.id, target.id)) {
      return response.conflict({
        errors: [{ message: `${target.nickName} is already a member of this channel` }],
      })
    }

    const ban = await Ban.query()
      .where('channel_id', channel.id)
      .where('banned_user_id', target.id)
      .first()
    if (ban && !isAdmin) {
      return response.forbidden({
        errors: [{ message: `${target.nickName} is banned from this channel` }],
      })
    }

    const invite = await db.transaction(async (trx) => {
      // an admin invite lifts the ban and resets the kick votes
      if (ban) {
        ban.useTransaction(trx)
        await ban.delete()
        await Kick.query({ client: trx })
          .where('channel_id', channel.id)
          .where('kicked_user_id', target.id)
          .delete()
      }
      // one invite row per (channel, user): reopen an old one if it exists
      return Invite.updateOrCreate(
        { channelId: channel.id, invitedUserId: target.id },
        { invitedBy: user.id, status: 'pending' },
        { client: trx }
      )
    })

    // live: the invited user sees the invite (same shape as in index) without reloading
    emitToUser(target.id, 'invite:new', {
      id: invite.id,
      channel: toDto(channel, target.id),
      invitedBy: user.nickName,
    })

    return response.noContent()
  }

  async revoke({ auth, params, request, response }: HttpContext) {
    const user = auth.getUserOrFail()
    const { nickName } = await request.validateUsing(channelUserValidator)
    const channel = await Channel.findOrFail(params.id)

    if (!channel.isPrivate) {
      return response.badRequest({
        errors: [{ message: '/revoke works only in private channels' }],
      })
    }
    if (channel.adminId !== user.id) {
      return response.forbidden({
        errors: [{ message: 'Only the channel admin can revoke access' }],
      })
    }

    const target = await findUserByNick(nickName)
    if (!target) {
      return response.notFound({ errors: [{ message: `User ${nickName} does not exist` }] })
    }
    if (target.id === user.id) {
      return response.badRequest({ errors: [{ message: 'You cannot revoke yourself' }] })
    }

    const membership = await isMember(channel.id, target.id)
    const pendingInvite = await Invite.query()
      .where('channel_id', channel.id)
      .where('invited_user_id', target.id)
      .where('status', 'pending')
      .first()
    if (!membership && !pendingInvite) {
      return response.notFound({
        errors: [{ message: `${target.nickName} is not a member of this channel` }],
      })
    }

    await db.transaction(async (trx) => {
      if (membership) {
        membership.useTransaction(trx)
        await membership.delete()
      }
      if (pendingInvite) {
        pendingInvite.useTransaction(trx)
        await pendingInvite.delete()
      }
    })

    leaveChannelRoom(target.id, channel.id)
    channelRemovedFor(target.id, channel, 'revoked')
    membersChanged(channel.id)
    return response.noContent()
  }

  async kick({ auth, params, request, response, serialize }: HttpContext) {
    const user = auth.getUserOrFail()
    const { nickName } = await request.validateUsing(channelUserValidator)
    const channel = await Channel.findOrFail(params.id)

    if (!(await isMember(channel.id, user.id))) {
      return response.forbidden({ errors: [{ message: 'You are not a member of this channel' }] })
    }
    const isAdmin = channel.adminId === user.id
    if (channel.isPrivate && !isAdmin) {
      return response.forbidden({
        errors: [{ message: 'Only the channel admin can kick in a private channel' }],
      })
    }

    const target = await findUserByNick(nickName)
    if (!target) {
      return response.notFound({ errors: [{ message: `User ${nickName} does not exist` }] })
    }
    if (target.id === user.id) {
      return response.badRequest({ errors: [{ message: 'You cannot kick yourself' }] })
    }
    if (target.id === channel.adminId) {
      return response.forbidden({ errors: [{ message: 'You cannot kick the channel admin' }] })
    }
    if (!(await isMember(channel.id, target.id))) {
      return response.notFound({
        errors: [{ message: `${target.nickName} is not a member of this channel` }],
      })
    }

    const result = await db.transaction(async (trx) => {
      // lock the channel so concurrent votes can't create two bans
      await Channel.query({ client: trx }).where('id', channel.id).forUpdate().firstOrFail()

      const removeFromChannel = async () => {
        await ChannelMember.query({ client: trx })
          .where('channel_id', channel.id)
          .where('user_id', target.id)
          .delete()
      }
      const ban = async (bannedBy: number | null) => {
        await Ban.updateOrCreate(
          { channelId: channel.id, bannedUserId: target.id },
          { bannedBy },
          { client: trx }
        )
        await removeFromChannel()
        await Invite.query({ client: trx })
          .where('channel_id', channel.id)
          .where('invited_user_id', target.id)
          .where('status', 'pending')
          .delete()
        await Kick.query({ client: trx })
          .where('channel_id', channel.id)
          .where('kicked_user_id', target.id)
          .delete()
      }

      if (isAdmin) {
        await ban(user.id)
        return { status: 'ok' as const, banned: true, votes: null }
      }

      const alreadyVoted = await Kick.query({ client: trx })
        .where('channel_id', channel.id)
        .where('kicked_user_id', target.id)
        .where('kicked_by', user.id)
        .first()
      if (alreadyVoted) return { status: 'duplicate' as const }

      await Kick.create(
        { channelId: channel.id, kickedUserId: target.id, kickedBy: user.id },
        { client: trx }
      )
      const [{ total }] = await Kick.query({ client: trx })
        .where('channel_id', channel.id)
        .where('kicked_user_id', target.id)
        .count('* as total')
        .pojo<{ total: string | number }>()
      const votes = Number(total)

      if (votes >= KICKS_TO_BAN) {
        await ban(null) // null = banned by members, not the admin
        return { status: 'ok' as const, banned: true, votes }
      }
      await removeFromChannel()
      return { status: 'ok' as const, banned: false, votes }
    })

    if (result.status === 'duplicate') {
      return response.conflict({
        errors: [{ message: `You have already kicked ${target.nickName} from this channel` }],
      })
    }
    leaveChannelRoom(target.id, channel.id) // every successful kick removes the target
    channelRemovedFor(target.id, channel, result.banned ? 'banned' : 'kicked')
    membersChanged(channel.id)
    return serialize({ banned: result.banned, votes: result.votes, needed: KICKS_TO_BAN })
  }
}
