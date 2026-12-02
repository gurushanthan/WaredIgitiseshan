import { DurableObject } from 'cloudflare:workers'
import { handleAsNodeRequest } from 'cloudflare:node'
import { DurableObjectDatabase } from './database.mjs'

export class WarehouseDatabase extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    globalThis.__WAREDIGITISE_STORAGE__ = ctx.storage
    globalThis.__WAREDIGITISE_DATABASE__ ||= new DurableObjectDatabase(() => globalThis.__WAREDIGITISE_STORAGE__)
    globalThis.__WAREDIGITISE_ENV__ = env
    globalThis.__WAREDIGITISE_CLOUDFLARE__ = true
    this.initialized = import('../mainframe-app/server.mjs')
  }

  async fetch(request) {
    await this.initialized
    globalThis.__WAREDIGITISE_STORAGE__ = this.ctx.storage
    return handleAsNodeRequest(8787, request)
  }
}

export default {
  fetch(request, env) {
    if (!new URL(request.url).pathname.startsWith('/api/')) return new Response('Not found', { status: 404 })
    const id = env.WAREHOUSE_DB.idFromName('waredigitise')
    return env.WAREHOUSE_DB.get(id).fetch(request)
  },
}