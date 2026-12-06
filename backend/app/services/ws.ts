import type { Server } from 'socket.io'

/**
 * Holds the Socket.IO server so controllers can push events to clients.
 * start/ws.ts creates the server and stores it here once Adonis is listening.
 *
 * Rooms:
 *  - user:<id>    every open tab of one user
 *  - channel:<id> every user who is a member of the channel (and not offline)
 */
let io: Server | null = null

export function setIo(server: Server) {
  io = server
}

export const userRoom = (userId: number) => `user:${userId}`
export const channelRoom = (channelId: number) => `channel:${channelId}`

/** Sends an event to everyone in a channel. */
export function emitToChannel(channelId: number, event: string, payload: unknown) {
  io?.to(channelRoom(channelId)).emit(event, payload)
}

/** Sends an event to all open tabs of one user. */
export function emitToUser(userId: number, event: string, payload: unknown) {
  io?.to(userRoom(userId)).emit(event, payload)
}

/** Adds all of a user's open sockets to a channel room (after they became a member). */
export function joinChannelRoom(userId: number, channelId: number) {
  io?.in(userRoom(userId)).socketsJoin(channelRoom(channelId))
}

/** Removes all of a user's open sockets from a channel room (after they stopped being a member). */
export function leaveChannelRoom(userId: number, channelId: number) {
  io?.in(userRoom(userId)).socketsLeave(channelRoom(channelId))
}

/** Empties a channel room (the channel was deleted). */
export function closeChannelRoom(channelId: number) {
  io?.in(channelRoom(channelId)).socketsLeave(channelRoom(channelId))
}

/**
 * Sends an event to several channels at once, plus the user's own tabs.
 * A socket that is in more than one of these rooms still gets it only once.
 */
export function emitToChannelsAndUser(
  channelIds: number[],
  userId: number,
  event: string,
  payload: unknown
) {
  io?.to([...channelIds.map(channelRoom), userRoom(userId)]).emit(event, payload)
}
