import UserTransformer from '#transformers/user_transformer'
import ChannelMember from '#models/channel_member'
import { statusValidator } from '#validators/user'
import { emitToChannelsAndUser, joinChannelRoom, leaveChannelRoom } from '#services/ws'
import type { HttpContext } from '@adonisjs/core/http'

export default class ProfileController {
  async show({ auth, serialize }: HttpContext) {
    return serialize(UserTransformer.transform(auth.getUserOrFail()))
  }

  /** PUT /account/status: saves online / dnd / offline and tells the user's channels */
  async updateStatus({ auth, request, serialize }: HttpContext) {
    const user = auth.getUserOrFail()
    const { status } = await request.validateUsing(statusValidator)

    user.status = status
    await user.save()

    const memberships = await ChannelMember.query().where('user_id', user.id)
    const channelIds = memberships.map((m) => m.channelId)

    // offline = no messages are delivered: take the user's sockets out of the channel rooms.
    // Back to online / dnd: put them back in (joining a room twice does nothing).
    for (const channelId of channelIds) {
      if (status === 'offline') leaveChannelRoom(user.id, channelId)
      else joinChannelRoom(user.id, channelId)
    }

    // other members update the dot in their member list; the user's other tabs update the menu
    emitToChannelsAndUser(channelIds, user.id, 'status:changed', { userId: user.id, status })

    return serialize(UserTransformer.transform(user))
  }
}
