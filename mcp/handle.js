import { callTool, tools } from './tools.js'

export async function handleMcp(message, context) {
  if (!message || message.jsonrpc !== '2.0' || !message.method) {
    return rpcError(message?.id ?? null, -32600, 'Invalid request')
  }
  if (message.id === undefined) return undefined
  if (message.method === 'initialize') {
    return rpc(message.id, {
      protocolVersion: '2025-03-26',
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'jewellery-shop', version: '1.0.0' },
    })
  }
  if (message.method === 'tools/list') {
    return rpc(message.id, { tools })
  }
  if (message.method === 'tools/call') {
    const params = message.params || {}
    const result = await callTool(params.name, params.arguments, context)
    return rpc(message.id, result)
  }
  return rpcError(message.id, -32601, `Method not found: ${message.method}`)
}

function rpc(id, result) {
  return { jsonrpc: '2.0', id, result }
}

function rpcError(id, code, message) {
  return { jsonrpc: '2.0', id, error: { code, message } }
}
