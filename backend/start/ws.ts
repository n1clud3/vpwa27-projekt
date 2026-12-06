/*
|--------------------------------------------------------------------------
| WebSocket server (Socket.IO)
|--------------------------------------------------------------------------
|
| Runs on the same port as the HTTP API (3333). REST stays in charge of
| actions; this socket only pushes events to clients so they update
| instantly instead of after a reload.
|
*/

import app from '@adonisjs/core/services/app'
import server from '@adonisjs/core/services/server'
import { Secret } from '@adonisjs/core/helpers'
import { Server } from 'socket.io'
import User from '#models/user'
import ChannelMember from '#models/channel_member'
import { channelRoom, setIo, userRoom } from '#services/ws'

// Preloads run before Adonis creates the Node HTTP server; "ready" runs after it,
// so this is the first moment getNodeServer() returns the real server.
app.ready(() => {
  const httpServer = server.getNodeServer()
  if (!httpServer) return // ace commands (migrations etc.) have no HTTP server

  const io = new Server(httpServer, {
    // dev: any origin, same as config/cors.ts
    cors: { origin: app.inDev ? true : [] },
  })

  // Runs once per connection, before "connection": checks the same oat_... token the REST API uses
  io.use(async (socket, next) => {
    const token: unknown = socket.handshake.auth.token
    if (typeof token !== 'string') return next(new Error('Unauthorized'))

    try {
      const accessToken = await User.accessTokens.verify(new Secret(token))
      if (!accessToken) return next(new Error('Unauthorized'))

      socket.data.userId = Number(accessToken.tokenableId)
      next()
    } catch {
      next(new Error('Unauthorized')) // e.g. the database is unreachable
    }
  })

  io.on('connection', async (socket) => {
    const userId: number = socket.data.userId
    const user = await User.find(userId)
    if (!user) return void socket.disconnect()

    /**
     * Typing: the client sends its unsent text ({ channelId, draft }) on every change,
     * and an empty draft when it is sent, cleared, or the user switches channel.
     * It is passed on to the other members of the channel, so they see "Ed is typing"
     * and can watch the draft live. Only sockets in the channel room may send it:
     * members who are not offline (non-members and offline users are never in it).
     */
    socket.on('typing', (payload: unknown) => {
      if (!payload || typeof payload !== 'object') return
      const { channelId, draft } = payload as { channelId?: unknown; draft?: unknown }
      if (typeof channelId !== 'number' || typeof draft !== 'string') return

      const room = channelRoom(channelId)
      if (!socket.rooms.has(room)) return
      socket.to(room).emit('typing', {
        channelId,
        userId,
        nickName: user.nickName,
        draft: draft.slice(0, 2000), // same limit as a message
      })
    })

    // closed tab / lost connection: their drafts disappear for everyone
    socket.on('disconnecting', () => {
      for (const room of socket.rooms) {
        if (!room.startsWith('channel:')) continue
        socket.to(room).emit('typing', {
          channelId: Number(room.slice('channel:'.length)),
          userId,
          nickName: user.nickName,
          draft: '',
        })
      }
    })

    // a room per user, so we can reach all of their tabs
    await socket.join(userRoom(userId))

    // offline = no messages are delivered, so stay out of the channel rooms
    // (ProfileController.updateStatus puts the sockets back when the user goes online)
    if (user.status === 'offline') return

    // a room per channel the user is a member of
    const memberships = await ChannelMember.query().where('user_id', userId)
    await socket.join(memberships.map((m) => channelRoom(m.channelId)))
  })

  setIo(io)
})
