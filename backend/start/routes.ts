/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| The routes file is used for defining the HTTP routes.
|
*/

import { middleware } from '#start/kernel'
import router from '@adonisjs/core/services/router'
import { controllers } from '#generated/controllers'

router.get('/', () => {
  return { hello: 'world' }
})

router
  .group(() => {
    router
      .group(() => {
        router.post('signup', [controllers.NewAccount, 'store'])
        router.post('login', [controllers.AccessTokens, 'store'])
      })
      .prefix('auth')
      .as('auth')

    router
      .group(() => {
        router.get('profile', [controllers.Profile, 'show'])
        router.put('status', [controllers.Profile, 'updateStatus'])
        router.post('logout', [controllers.AccessTokens, 'destroy'])
      })
      .prefix('account')
      .as('profile')
      .use(middleware.auth())

    router
      .group(() => {
        router.get('/', [controllers.Channels, 'index'])
        router.post('/', [controllers.Channels, 'create'])
        router.delete('/:id', [controllers.Channels, 'destroy'])
        router.delete('/:id/membership', [controllers.Channels, 'leave'])
        router.post('/invites/:id/accept', [controllers.Channels, 'acceptInvite'])
        router.post('/invites/:id/decline', [controllers.Channels, 'declineInvite'])
        router.get('/:id/messages', [controllers.Messages, 'index'])
        router.post('/:id/messages', [controllers.Messages, 'store'])
        router.post('/join', [controllers.Channels, 'join'])
        router.post('/:id/invites', [controllers.Channels, 'invite'])
        router.post('/:id/revoke', [controllers.Channels, 'revoke'])
        router.post('/:id/kick', [controllers.Channels, 'kick'])
        router.get('/:id/members', [controllers.Channels, 'members'])
      })
      .prefix('channels')
      .as('channels')
      .use(middleware.auth())
  })
  .prefix('/api/v1')
