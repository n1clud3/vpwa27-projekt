import { DateTime } from 'luxon'
import Channel from '#models/channel'
import { closeChannelRoom, emitToChannel } from '#services/ws'

/** A channel with no new message for this long stops existing (its name can be used again). */
const INACTIVE_DAYS = 30

/**
 * Deletes channels that have been inactive for INACTIVE_DAYS and tells their online members.
 * Called before anything that looks channels up by name or id (list, join, create, send),
 * so an expired channel is never joined, written to, or blocks its name.
 */
export async function deleteInactiveChannels() {
  const cutoff = DateTime.now().minus({ days: INACTIVE_DAYS }).toSQL()!
  const expired = await Channel.query().where('last_activity', '<', cutoff)
  if (expired.length === 0) return

  // members, messages, invites, kicks and bans go with it (ON DELETE CASCADE)
  await Channel.query()
    .whereIn(
      'id',
      expired.map((c) => c.id)
    )
    .delete()

  for (const channel of expired) {
    emitToChannel(channel.id, 'channel:removed', {
      channelId: channel.id,
      name: channel.name,
      reason: 'expired',
    })
    closeChannelRoom(channel.id)
  }
}
