/* eslint-disable prettier/prettier */
import type { AdonisEndpoint } from '@tuyau/core/types'
import type { Registry } from './schema.d.ts'
import type { ApiDefinition } from './tree.d.ts'

export type { Route, Path } from './schema.d.ts'

const placeholder: any = {}

const routes = {
  'auth.new_account.store': {
    methods: ["POST"],
    pattern: '/api/v1/auth/signup',
    tokens: [[0,"api"],[0,"v1"],[0,"auth"],[0,"signup"]],
    types: placeholder as Registry['auth.new_account.store']['types'],
  },
  'auth.access_tokens.store': {
    methods: ["POST"],
    pattern: '/api/v1/auth/login',
    tokens: [[0,"api"],[0,"v1"],[0,"auth"],[0,"login"]],
    types: placeholder as Registry['auth.access_tokens.store']['types'],
  },
  'profile.profile.show': {
    methods: ["GET","HEAD"],
    pattern: '/api/v1/account/profile',
    tokens: [[0,"api"],[0,"v1"],[0,"account"],[0,"profile"]],
    types: placeholder as Registry['profile.profile.show']['types'],
  },
  'profile.profile.update_status': {
    methods: ["PUT"],
    pattern: '/api/v1/account/status',
    tokens: [[0,"api"],[0,"v1"],[0,"account"],[0,"status"]],
    types: placeholder as Registry['profile.profile.update_status']['types'],
  },
  'profile.access_tokens.destroy': {
    methods: ["POST"],
    pattern: '/api/v1/account/logout',
    tokens: [[0,"api"],[0,"v1"],[0,"account"],[0,"logout"]],
    types: placeholder as Registry['profile.access_tokens.destroy']['types'],
  },
  'channels.channels.index': {
    methods: ["GET","HEAD"],
    pattern: '/api/v1/channels',
    tokens: [[0,"api"],[0,"v1"],[0,"channels"]],
    types: placeholder as Registry['channels.channels.index']['types'],
  },
  'channels.channels.create': {
    methods: ["POST"],
    pattern: '/api/v1/channels',
    tokens: [[0,"api"],[0,"v1"],[0,"channels"]],
    types: placeholder as Registry['channels.channels.create']['types'],
  },
  'channels.channels.destroy': {
    methods: ["DELETE"],
    pattern: '/api/v1/channels/:id',
    tokens: [[0,"api"],[0,"v1"],[0,"channels"],[1,"id"]],
    types: placeholder as Registry['channels.channels.destroy']['types'],
  },
  'channels.channels.leave': {
    methods: ["DELETE"],
    pattern: '/api/v1/channels/:id/membership',
    tokens: [[0,"api"],[0,"v1"],[0,"channels"],[1,"id"],[0,"membership"]],
    types: placeholder as Registry['channels.channels.leave']['types'],
  },
  'channels.channels.accept_invite': {
    methods: ["POST"],
    pattern: '/api/v1/channels/invites/:id/accept',
    tokens: [[0,"api"],[0,"v1"],[0,"channels"],[0,"invites"],[1,"id"],[0,"accept"]],
    types: placeholder as Registry['channels.channels.accept_invite']['types'],
  },
  'channels.channels.decline_invite': {
    methods: ["POST"],
    pattern: '/api/v1/channels/invites/:id/decline',
    tokens: [[0,"api"],[0,"v1"],[0,"channels"],[0,"invites"],[1,"id"],[0,"decline"]],
    types: placeholder as Registry['channels.channels.decline_invite']['types'],
  },
  'channels.messages.index': {
    methods: ["GET","HEAD"],
    pattern: '/api/v1/channels/:id/messages',
    tokens: [[0,"api"],[0,"v1"],[0,"channels"],[1,"id"],[0,"messages"]],
    types: placeholder as Registry['channels.messages.index']['types'],
  },
  'channels.messages.store': {
    methods: ["POST"],
    pattern: '/api/v1/channels/:id/messages',
    tokens: [[0,"api"],[0,"v1"],[0,"channels"],[1,"id"],[0,"messages"]],
    types: placeholder as Registry['channels.messages.store']['types'],
  },
  'channels.channels.join': {
    methods: ["POST"],
    pattern: '/api/v1/channels/join',
    tokens: [[0,"api"],[0,"v1"],[0,"channels"],[0,"join"]],
    types: placeholder as Registry['channels.channels.join']['types'],
  },
  'channels.channels.invite': {
    methods: ["POST"],
    pattern: '/api/v1/channels/:id/invites',
    tokens: [[0,"api"],[0,"v1"],[0,"channels"],[1,"id"],[0,"invites"]],
    types: placeholder as Registry['channels.channels.invite']['types'],
  },
  'channels.channels.revoke': {
    methods: ["POST"],
    pattern: '/api/v1/channels/:id/revoke',
    tokens: [[0,"api"],[0,"v1"],[0,"channels"],[1,"id"],[0,"revoke"]],
    types: placeholder as Registry['channels.channels.revoke']['types'],
  },
  'channels.channels.kick': {
    methods: ["POST"],
    pattern: '/api/v1/channels/:id/kick',
    tokens: [[0,"api"],[0,"v1"],[0,"channels"],[1,"id"],[0,"kick"]],
    types: placeholder as Registry['channels.channels.kick']['types'],
  },
  'channels.channels.members': {
    methods: ["GET","HEAD"],
    pattern: '/api/v1/channels/:id/members',
    tokens: [[0,"api"],[0,"v1"],[0,"channels"],[1,"id"],[0,"members"]],
    types: placeholder as Registry['channels.channels.members']['types'],
  },
} as const satisfies Record<string, AdonisEndpoint>

export { routes }

export const registry = {
  routes,
  $tree: {} as ApiDefinition,
}

declare module '@tuyau/core/types' {
  export interface UserRegistry {
    routes: typeof routes
    $tree: ApiDefinition
  }
}
