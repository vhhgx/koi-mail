# Lumina Agent CLI

Use the CLI for setup, authentication state, MCP configuration, token diagnostics, and local troubleshooting.

## Install

```bash
npm install -g @lumina-mail/agent
```

The command entrypoint is:

```bash
lumina-agent
```

## Auth Commands

Check state first:

```bash
lumina-agent status
```

Login with browser-based device authorization:

```bash
lumina-agent login --url <Lumina Mail URL>
```

Reauthorize when permissions, default sender, selected mailboxes, or token validity need to change:

```bash
lumina-agent reauthorize
```

Clear local auth:

```bash
lumina-agent logout
```

Clear local auth and revoke the remote credential:

```bash
lumina-agent logout --revoke
```

Only print the token when explicitly requested:

```bash
lumina-agent token --show
```

Treat printed tokens as secrets. Do not include them in final answers, logs, or documentation.

## MCP Commands

Generate config for Codex:

```bash
lumina-agent mcp-config --format codex
```

Other supported formats:

```bash
lumina-agent mcp-config --format claude
lumina-agent mcp-config --format generic
```

Start the stdio MCP server:

```bash
lumina-agent mcp
```

`mcp` needs an Agent token from local config or environment.

## Environment

- `LUMINA_AGENT_CONFIG`: override local config file path.
- `LUMINA_MAIL_URL`: default Lumina Mail base URL.
- `LUMINA_AGENT_TOKEN`: Agent bearer token for CLI/MCP.
- `AGENT_API_KEY`: alternate Agent bearer token variable.
- `MCP_AGENT_TOKEN`: alternate Agent bearer token variable.

Local config stores tokens in the system keychain when available. If keychain storage is unavailable, the config file must be written with `0600` permissions.

## Mail Commands

Current stable CLI scope is auth, status, logout, token diagnostics, MCP config, and MCP stdio. Direct mailbox/message commands are planned but must not be assumed unless `lumina-agent help` or the installed package confirms them.

For mail work today, use MCP tools after CLI login and MCP setup.
