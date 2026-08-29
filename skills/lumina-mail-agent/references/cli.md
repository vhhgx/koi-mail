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

Current Lumina Agent builds include direct mail commands backed by Lumina Mail MCP tools. Prefer MCP tools inside Codex, but use these commands for human shell workflows, scripts, and fallback troubleshooting.

List authorized mailboxes:

```bash
lumina-agent mailboxes
```

List, search, and read messages:

```bash
lumina-agent messages list --account <accountId> --folder INBOX --take 20
lumina-agent messages list --from sender@example.com --has-attachment --unread --date-from 2026-07-01 --date-to 2026-07-07
lumina-agent messages search "invoice" --account <accountId> --from sender@example.com --has-attachment --take 20
lumina-agent messages read <messageId>
lumina-agent messages analyze <messageId>
lumina-agent threads read <messageId>
```

List and download attachments:

```bash
lumina-agent attachments list <messageId>
lumina-agent attachments download <attachmentId> --output ./downloads
lumina-agent attachments download <attachmentId> --output ./downloads --operation-id <operationId>
lumina-agent attachments upload --account <accountId> ./file.pdf
```

Create drafts, send, and reply:

```bash
lumina-agent drafts create --to user@example.com --subject "Subject" --text "Draft body" --attachment-id <uploadedAttachmentId>
lumina-agent send --to user@example.com --subject "Subject" --text "Body" --attachment-id <uploadedAttachmentId>
lumina-agent reply <messageId> --text "Reply body" --attachment-id <uploadedAttachmentId>
```

Use `attachments upload` for local files before creating a draft, sending, or replying with attachments. The returned attachment ID belongs to the selected `accountId`; use it only with that sender account.

Update state:

```bash
lumina-agent mark <messageId> --read true
lumina-agent mark <messageId> --flagged true
lumina-agent archive <messageId>
lumina-agent delete <messageId>
lumina-agent delete <messageId> --operation-id <operationId>
lumina-agent batch --action archive <messageId1> <messageId2>
lumina-agent batch --action delete <messageId1> <messageId2> --operation-id <operationId>
```

Most commands support `--json` for scripting. If a write or risky attachment operation prints a confirmation URL, the user must confirm in Lumina Mail and then retry with `--operation-id`.

Older installed versions may not include direct mail commands. If a command is missing, run `lumina-agent help`, then use MCP tools instead.
