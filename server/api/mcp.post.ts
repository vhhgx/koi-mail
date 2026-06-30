import { requireAgent } from '../utils/agent-auth'
import { handleHttpMcpJsonRpc, type JsonRpcRequest } from '../utils/mcp-tools'

export default defineEventHandler(async (event) => {
  const request = await readBody<JsonRpcRequest>(event)
  return await handleHttpMcpJsonRpc(event, request, () => requireAgent(event))
})
