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

    // a room per user, so we can reach all of their tabs
    await socket.join(userRoom(userId))

    // offline = no messages are delivered, so stay out of the channel rooms
    // (ProfileController.updateStatus puts the sockets back when the user goes online)
    const user = await User.find(userId)
    if (!user || user.status === 'offline') return

    // a room per channel the user is a member of
    const memberships = await ChannelMember.query().where('user_id', userId)
    await socket.join(memberships.map((m) => channelRoom(m.channelId)))
  })

  setIo(io)
})
