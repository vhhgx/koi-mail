import { describe, expect, it } from 'vitest'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import {
  isPrivateIpv4,
  isPrivateIpv6,
  isPublicIp,
  parseHttpUrl,
  parseIpv6,
  resolveOutboundHostname,
  safeHttpRequest,
} from '../server/utils/url-safety.js'

describe('parseHttpUrl', () => {
  it('accepts http and https', () => {
    expect(parseHttpUrl('https://example.com/a').hostname).toBe('example.com')
    expect(parseHttpUrl('http://example.com').protocol).toBe('http:')
  })

  it('rejects non-http schemes', () => {
    for (const url of ['file:///etc/passwd', 'gopher://example.com/', 'ftp://example.com/']) {
      expect(() => parseHttpUrl(url)).toThrow()
    }
  })

  it('rejects embedded credentials', () => {
    expect(() => parseHttpUrl('https://user:pass@example.com/')).toThrow()
  })

  it('rejects malformed urls', () => {
    expect(() => parseHttpUrl('not a url')).toThrow()
  })
})

describe('isPrivateIpv4', () => {
  it('blocks loopback, RFC1918, link-local and CGNAT', () => {
    for (const address of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.16.0.1', '169.254.169.254', '100.100.100.200', '0.0.0.0']) {
      expect(isPrivateIpv4(address), address).toBe(true)
    }
  })

  it('allows public addresses', () => {
    for (const address of ['8.8.8.8', '1.1.1.1', '93.184.216.34', '100.63.0.1', '100.128.0.1']) {
      expect(isPrivateIpv4(address), address).toBe(false)
    }
  })
})

describe('isPrivateIpv6', () => {
  it('blocks loopback, unspecified, ULA, link-local and multicast', () => {
    for (const address of ['::1', '::', 'fc00::1', 'fd12:3456::1', 'fe80::1', 'ff02::1']) {
      expect(isPrivateIpv6(address), address).toBe(true)
    }
  })

  it('blocks IPv4-mapped private addresses', () => {
    expect(isPrivateIpv6('::ffff:127.0.0.1')).toBe(true)
    expect(isPrivateIpv6('::ffff:169.254.169.254')).toBe(true)
    expect(isPrivateIpv6('::ffff:8.8.8.8')).toBe(false)
  })

  it('allows public addresses', () => {
    expect(isPrivateIpv6('2606:4700:4700::1111')).toBe(false)
  })
})

describe('parseIpv6', () => {
  it('expands compressed forms', () => {
    expect(parseIpv6('::1')).toBe(1n)
    expect(parseIpv6('2001:db8::1')).toBe(0x20010db8000000000000000000000001n)
  })

  it('rejects malformed input', () => {
    expect(parseIpv6('2001:::1')).toBeNull()
    expect(parseIpv6('gggg::1')).toBeNull()
  })
})

describe('isPublicIp', () => {
  it('requires a valid non-private address', () => {
    expect(isPublicIp('8.8.8.8')).toBe(true)
    expect(isPublicIp('127.0.0.1')).toBe(false)
    expect(isPublicIp('not-an-ip')).toBe(false)
  })
})

describe('resolveOutboundHostname', () => {
  it('blocks localhost and private literals by default', async () => {
    for (const host of ['localhost', 'sub.localhost', '127.0.0.1', '10.0.0.5', '169.254.169.254', '100.100.100.200']) {
      await expect(resolveOutboundHostname(host), host).rejects.toThrow()
    }
  })

  it('blocks metadata hostnames even when private networks are allowed', async () => {
    for (const host of ['metadata.google.internal', '169.254.169.254', '100.100.100.200', 'fd00:ec2::254']) {
      await expect(resolveOutboundHostname(host, { allowPrivateNetwork: true }), host).rejects.toThrow()
    }
  })

  it('allows loopback and RFC1918 only in private-network mode', async () => {
    for (const host of ['localhost', '127.0.0.1', '192.168.1.10']) {
      const records = await resolveOutboundHostname(host, { allowPrivateNetwork: true })
      expect(records.length, host).toBeGreaterThan(0)
    }
  })

  it('accepts public IP literals without DNS', async () => {
    const records = await resolveOutboundHostname('93.184.216.34')
    expect(records[0]!.address).toBe('93.184.216.34')
  })
})

describe('safeHttpRequest against a real loopback server', () => {
  async function withLoopbackServer(run: (origin: string, hits: string[]) => Promise<void>) {
    const hits: string[] = []
    const server: Server = createServer((req, res) => {
      hits.push(`${req.method} ${req.url}`)
      res.writeHead(200, { 'content-type': 'text/plain' })
      res.end('INTERNAL-SECRET-RESPONSE')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address() as AddressInfo
    try {
      await run(`http://127.0.0.1:${port}`, hits)
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  }

  it('refuses to reach loopback and never sends the request', async () => {
    await withLoopbackServer(async (origin, hits) => {
      await expect(safeHttpRequest(`${origin}/internal`, { codePrefix: 'TEST' })).rejects.toThrow()
      expect(hits).toEqual([])
    })
  })

  it('refuses loopback POST used by the unsubscribe flow', async () => {
    await withLoopbackServer(async (origin, hits) => {
      await expect(safeHttpRequest(`${origin}/unsubscribe`, {
        method: 'POST',
        body: 'List-Unsubscribe=One-Click',
        codePrefix: 'UNSUBSCRIBE',
      })).rejects.toThrow()
      expect(hits).toEqual([])
    })
  })

  it('refuses localhost name and IPv6 loopback', async () => {
    await withLoopbackServer(async (origin, hits) => {
      const port = new URL(origin).port
      for (const target of [`http://localhost:${port}/`, `http://[::1]:${port}/`]) {
        await expect(safeHttpRequest(target, { codePrefix: 'TEST' }), target).rejects.toThrow()
      }
      expect(hits).toEqual([])
    })
  })

  it('allows loopback in admin private-network mode and flags the response as private', async () => {
    await withLoopbackServer(async (origin, hits) => {
      const response = await safeHttpRequest(`${origin}/ollama`, {
        allowPrivateNetwork: true,
        codePrefix: 'AI_UPSTREAM',
      })
      expect(response.status).toBe(200)
      expect(response.privateTarget).toBe(true)
      expect(hits).toEqual(['GET /ollama'])
    })
  })

  it('blocks IPv4-mapped IPv6 metadata even in private-network mode', async () => {
    for (const host of ['[::ffff:169.254.169.254]', '[::ffff:100.100.100.200]', '[::169.254.169.254]']) {
      await expect(
        resolveOutboundHostname(host, { allowPrivateNetwork: true }),
        host,
      ).rejects.toThrow()
    }
  })
})

describe('safeHttpRequest redirect handling', () => {
  type Seen = { method: string, url: string, authorization?: string, body: string }

  async function withRedirectChain(
    redirectStatus: number,
    crossOrigin: boolean,
    run: (originA: string, seenB: Seen[]) => Promise<void>,
  ) {
    const seenB: Seen[] = []
    const serverB = createServer((req, res) => {
      let body = ''
      req.on('data', (chunk) => { body += chunk })
      req.on('end', () => {
        seenB.push({ method: req.method ?? '', url: req.url ?? '', authorization: req.headers.authorization, body })
        res.writeHead(200, { 'content-type': 'text/plain' })
        res.end('landed')
      })
    })
    await new Promise<void>((r) => serverB.listen(0, '127.0.0.1', r))
    const originB = `http://127.0.0.1:${(serverB.address() as AddressInfo).port}`

    const serverA = createServer((req, res) => {
      // 同源跳转指回 A 自身的 /final，跨域跳转指向 B
      res.writeHead(redirectStatus, { location: crossOrigin ? `${originB}/landing` : `${originA}/final` })
      res.end()
    })
    await new Promise<void>((r) => serverA.listen(0, '127.0.0.1', r))
    const originA = `http://127.0.0.1:${(serverA.address() as AddressInfo).port}`

    try {
      await run(originA, seenB)
    } finally {
      await new Promise<void>((r) => serverA.close(() => r()))
      await new Promise<void>((r) => serverB.close(() => r()))
    }
  }

  it('strips Authorization and body when redirected cross-origin (302 + POST)', async () => {
    await withRedirectChain(302, true, async (originA, seenB) => {
      await safeHttpRequest(`${originA}/start`, {
        allowPrivateNetwork: true,
        method: 'POST',
        body: 'secret-body',
        headers: { authorization: 'Bearer SUPER-SECRET-KEY', 'content-type': 'application/json' },
        codePrefix: 'AI_UPSTREAM',
      })
      expect(seenB).toHaveLength(1)
      expect(seenB[0]!.authorization).toBeUndefined()
      expect(seenB[0]!.method).toBe('GET')
      expect(seenB[0]!.body).toBe('')
    })
  })

  it('converts 303 to GET even for a cross-origin POST', async () => {
    await withRedirectChain(303, true, async (originA, seenB) => {
      await safeHttpRequest(`${originA}/start`, {
        allowPrivateNetwork: true,
        method: 'POST',
        body: 'payload',
        headers: { authorization: 'Bearer KEY' },
        codePrefix: 'AI_UPSTREAM',
      })
      expect(seenB[0]!.method).toBe('GET')
      expect(seenB[0]!.body).toBe('')
      expect(seenB[0]!.authorization).toBeUndefined()
    })
  })

  it('preserves method and body on 307 cross-origin but still strips credentials', async () => {
    await withRedirectChain(307, true, async (originA, seenB) => {
      await safeHttpRequest(`${originA}/start`, {
        allowPrivateNetwork: true,
        method: 'POST',
        body: 'payload',
        headers: { authorization: 'Bearer KEY', 'content-type': 'text/plain' },
        codePrefix: 'AI_UPSTREAM',
      })
      expect(seenB[0]!.method).toBe('POST')
      expect(seenB[0]!.body).toBe('payload')
      expect(seenB[0]!.authorization).toBeUndefined()
    })
  })
})