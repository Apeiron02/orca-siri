# Orca Siri bridge: design

## Purpose
Give a task to an Orca chat by voice, without touching the phone, and hear the result briefly.
A hobby and learning project, shared in case it is useful to others.

## Goals
- A Siri Shortcut holds a spoken conversation with a chosen Orca chat.
- "status" reads the latest state and a one or two sentence summary of the reply.
- No Mac and no Apple entitlement needed.
- English and Turkish, chosen by the route the shortcut calls.

## Non-goals
- A CarPlay app (a possible second stage).
- Speaking a reply on its own when a long task finishes.
- Terminal agents; only chat sessions.
- Sessions on a remote computer.

## Must not happen
- Approving permissions by voice. The bridge only sends messages.
- Exposing the bridge to the internet or the home network.

## Approaches considered
1. **Siri Shortcut plus a bridge on the computer (chosen).** Needs no Mac; the reply to a long
   task has to be asked for.
2. **A CarPlay voice app.** More natural; needs a Mac, iOS 26.4+ and Apple's entitlement.
3. **A Telegram bot.** Siri can read incoming messages in the car; content passes through a
   third party's server.

## How it works
```
Siri Shortcut  --(HTTP with a secret key, over Tailscale)-->  bridge (Node)  -->  orca agent list/send/wait/read
               <------------------- short sentence -------------------
```
- The bridge listens only on the computer's Tailscale address and checks the key on every request.
- Target chat: the one whose project, workspace or title is named (the first words of a long name
  are enough), else the one last sent to, else the most recently updated. A sentence that opens with
  a project that has no open chat is not sent.
- Ask: send the message and wait up to 15 seconds. Summarize if it finished, otherwise say it is
  still running. A message to a busy chat is queued.
- Status: working, waiting for a person, or done with a summary of the last reply. An old reply is
  never read as a new one: completion is confirmed for the request that was sent.
- Summaries use `claude -p` with tools disabled.

## Known limits
- The computer must be awake with Orca and the bridge running.
- A later turn's reply can be read as the answer to an earlier message.
- Behaviour on a locked phone and in CarPlay is unverified.
