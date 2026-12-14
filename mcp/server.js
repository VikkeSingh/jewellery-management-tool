import 'dotenv/config'
import http from 'node:http'
import { handleMcp } from './handle.js'

const port = Number(process.env.MCP_PORT || 8790)
const api = process.env.JEWELLERY_API_URL || 'http://127.0.0.1:4000'

const server = http.createServer(async (req, res) => {
  if (req.method !== 'POST' || req.url !== '/mcp') {
    res.writeHead(404)
    res.end()
    return
  }
  try {
    const message = JSON.parse(await readBody(req))
    const result = await handleMcp(message, {
      cookie: req.headers['x-shop-cookie'] || '',
      agreed: req.headers['x-user-agreed'] === '1',
      shop,
    })
    if (!result) {
      res.writeHead(202)
      res.end()
      return
    }
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify(result))
  } catch (err) {
    res.writeHead(400, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: err.message } }))
  }
})

server.listen(port, '127.0.0.1', () => {
  console.log(`Jewellery MCP listening at http://127.0.0.1:${port}/mcp`)
})

async function shop(cookie, method, path, body) {
  const res = await fetch(`${api}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      cookie,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Shop API returned ${res.status}`)
  return data
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks).toString()))
    req.on('error', reject)
  })
}
