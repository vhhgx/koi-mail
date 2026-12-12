# Koi Agent CLI

Use the CLI for setup, authentication state, MCP configuration, token diagnostics, and local troubleshooting.

## Install

```bash
npm install -g @koi-mail/agent
```

The command entrypoint is:

```bash
koi-agent
```

## Auth Commands

Check state first:

```bash
koi-agent status
```

Login with browser-based device authorization:

```bash
koi-agent login --url <Koi Mail URL>
```

Reauthorize when permissions, default sender, selected mailboxes, or token validity need to change:

```bash
koi-agent reauthorize
```

Clear local auth:

```bash
koi-agent logout
```

Clear local auth and revoke the remote credential:

```bash
koi-agent logout --revoke
```

Only print the token when explicitly requested:

```bash
koi-agent token --show
```

Treat printed tokens as secrets. Do not include them in final answers, logs, or documentation.

## MCP Commands

Generate config for Codex:

```bash
koi-agent mcp-config --format codex
```

Other supported formats:

```bash
koi-agent mcp-config --format claude
koi-agent mcp-config --format generic
```

Start the stdio MCP server:

```bash
koi-agent mcp
```

`mcp` needs an Agent token from local config or environment.

## Environment

- `KOI_AGENT_CONFIG`: override local config file path.
- `KOI_MAIL_URL`: default Koi Mail base URL.
- `KOI_AGENT_TOKEN`: Agent bearer token for CLI/MCP.
- `AGENT_API_KEY`: alternate Agent bearer token variable.
- `MCP_AGENT_TOKEN`: alternate Agent bearer token variable.

Local config stores tokens in the system keychain when available. If keychain storage is unavailable, the config file must be written with `0600` permissions.

## Mail Commands

Current Koi Agent builds include direct mail commands backed by Koi Mail MCP tools. Prefer MCP tools inside Codex, but use these commands for human shell workflows, scripts, and fallback troubleshooting.

List authorized mailboxes:

```bash
koi-agent mailboxes
```

List, search, and read messages:

```bash
koi-agent messages list --account <accountId> --folder INBOX --take 20
koi-agent messages list --from sender@example.com --has-attachment --unread --date-from 2026-07-01 --date-to 2026-07-07
koi-agent messages search "invoice" --account <accountId> --from sender@example.com --has-attachment --take 20
koi-agent messages read <messageId>
koi-agent messages analyze <messageId>
koi-agent threads read <messageId>
```

List and download attachments:

```bash
koi-agent attachments list <messageId>
koi-agent attachments download <attachmentId> --output ./downloads
koi-agent attachments download <attachmentId> --output ./downloads --operation-id <operationId>
koi-agent attachments upload --account <accountId> ./file.pdf
```

Create drafts, send, and reply:

```bash
koi-agent drafts create --to user@example.com --subject "Subject" --text "Draft body" --attachment-id <uploadedAttachmentId>
koi-agent send --to user@example.com --subject "Subject" --text "Body" --attachment-id <uploadedAttachmentId>
koi-agent reply <messageId> --text "Reply body" --attachment-id <uploadedAttachmentId>
```

Use `attachments upload` for local files before creating a draft, sending, or replying with attachments. The returned attachment ID belongs to the selected `accountId`; use it only with that sender account.

Update state:

```bash
koi-agent mark <messageId> --read true
koi-agent mark <messageId> --flagged true
koi-agent archive <messageId>
koi-agent delete <messageId>
koi-agent delete <messageId> --operation-id <operationId>
koi-agent batch --action archive <messageId1> <messageId2>
koi-agent batch --action delete <messageId1> <messageId2> --operation-id <operationId>
```

Most commands support `--json` for scripting. If a write or risky attachment operation prints a confirmation URL, the user must confirm in Koi Mail and then retry with `--operation-id`.

Older installed versions may not include direct mail commands. If a command is missing, run `koi-agent help`, then use MCP tools instead.
