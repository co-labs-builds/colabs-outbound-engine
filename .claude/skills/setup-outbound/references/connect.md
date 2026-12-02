# Connecting a tool to this session

This makes the tool readable by Claude during setup: their CRM personas, their positioning docs, their campaign names. It's separate from connecting the tool to the app (webhooks, keys in the Connect tab), which happens in Phase 7. Say which one you mean.

## Step 1: Find out where they're running

Check your own environment, or ask in one question:

- **Claude Code in a terminal or IDE:** MCP servers are added with `claude mcp add` and signed in through `/mcp`.
- **Claude desktop or claude.ai:** Connectors are turned on in Settings → Connectors. The app usually lists the popular ones (Google Drive, Notion, HubSpot, Slack and others) with one-click setup.

## Step 2: Find the official connector

- **Desktop or claude.ai:** Check the connector directory first.
- **Claude Code:** Look up the vendor's own docs for an official MCP server URL. Search the vendor's site ("<tool> MCP server"). Only use a URL from the vendor's own domain or docs. Never use a third-party server for a tool that holds customer data unless the user picks it knowingly.
- **No official connector:** Say so in one line and move to the walkthrough, or to the files option below.

Before adding anything, show the user the exact server name and URL, and get a "yes".

## Step 3: Add it

### Claude Code
```
claude mcp add --transport http <name> <url>
```
Use the default (local) scope, not `--scope project`. Project scope writes to `.mcp.json` in the repo, which may get committed. After adding it, tell them to run `/mcp`, pick the server and sign in in the browser. Sign-in is theirs to do. Never handle their password. Some clients only load new tools after a restart. If the tools don't appear, ask them to restart the session. Your saved progress in `.ensemble/setup.json` lets you resume.

### Desktop or claude.ai
Walk them through it one step at a time: Settings → Connectors → find the tool → Connect → sign in → allow. Then ask them to start a new message here, or continue, so the tools load.

## Step 4: Confirm it works

Make one small read, such as listing one record, one doc title or one campaign name. Tell them what you saw in one line. If it fails, show the error in plain words and offer the walkthrough instead.

## When nothing connects: files are fine

For brand context, a connector is a nice-to-have. Offer these instead:

- **Drop files into the repo:** put PDFs, docs or exports in `context/` (gitignored), and you'll read them.
- **Paste links:** public pages like their website, pricing page or case studies can be fetched.
- **Paste the text:** into the chat.

For tool data like campaigns and CRM records, a CSV export works for the first pass.
