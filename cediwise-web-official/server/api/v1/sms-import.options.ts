import {
  defineEventHandler,
  setResponseHeaders,
  setResponseStatus,
} from 'nitro/h3'

export default defineEventHandler((event) => {
  setResponseHeaders(event, {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers':
      'authorization, content-type, x-client-info, apikey, x-supabase-access-token, x-access-token',
  })
  setResponseStatus(event, 204)
  return ''
})
