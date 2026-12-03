import { io } from 'socket.io-client';

/**
 * One Socket.IO connection to the backend (same server and port as the REST API).
 * It only receives live events; actions still go through REST (api/client.ts).
 * boot/socket.ts connects it after login and disconnects it on logout.
 */
export const socket = io('http://localhost:3333', {
  autoConnect: false, // wait until we have a token
});

export function connectSocket(token: string) {
  socket.auth = { token }; // read on the backend in start/ws.ts
  socket.disconnect().connect(); // reconnect in case it was open with another user's token
}

export function disconnectSocket() {
  socket.disconnect();
}
