# Chronn

![Copies on the latest version](https://img.shields.io/github/downloads/eaeniko/chronn/latest/contagem?label=copies%20on%20the%20latest%20version)

**English** · [Português](README.pt-BR.md)

**Know where your time went, at work and outside it.**

Chronn is a timer app for your computer. **Nothing counts until you allow it:** you choose each
program, site, folder or AI session, and which timer it goes to. The rest doesn't count. Everything
stays on your computer, and Chronn collects nothing.

What you can count:

- **Any program or site:** Figma, a spreadsheet, a course, a game. Once linked to a timer, it counts
  while you use it.
- **Each AI session in its own timer:** three projects open in Claude Code count in three timers,
  even while you do something else. Today this works with Claude (Claude Code and Chat in the Claude
  app). Other AIs count as a program or site, while you use them.
- **What happens away from the computer:** a meeting or a call, with ▶.

When a new program or session shows up, Chronn asks which timer to count it in. You can answer that
it doesn't count, or turn off the question for programs.

What it's for:

- End the day knowing how much went to each client, project or course, without trying to remember.
- Bill or log hours with the right number.
- See how much the AI worked while you did something else.
- Keep work, study and leisure apart, each with its own total.

**Where it runs:** Windows today. Linux and macOS are planned.

> **Alpha.** Chronn is in early development: expect rough edges, and back up your data before
> updating. Feedback is welcome in [Issues](../../issues).

- **Local:** everything runs on your computer. Chronn uses no AI and collects nothing about you or
  your work. It only goes online to ask GitHub whether there is a new version and, once a week and
  on each new version, to download an empty file from GitHub: that file's download count tells how
  many copies are in use. Nothing identifies you or your copy. You can turn off the count, or the
  whole check, in Settings → About.
- **For your personal tracking**, not for company monitoring.

## What it does

- Groups of timers with ▶ / ⏸ / ■ and activities (Work, Meeting, Study...).
- A small dock, always in view, showing what is running.
- Pauses by itself when you are away from the computer.
- Programs and sites count once linked to a timer: it runs while that program or site has the
  focus and you are using the computer. For now, Chronn reads the site only in Microsoft Edge;
  any other browser counts as a whole, like any program. Edge's InPrivate windows never count.
  Chronn keeps only the program or the site you choose and the names of the programs it already
  asked about, never the page title or address.
- With Claude Code connected (hooks), each conversation counts in its folder's timer; a new
  conversation asks which timer to use, showing its name, where it comes from and its folder.
  Work Claude keeps doing in the background (subagents, tests, builds) counts until it's done;
  dev servers don't.
- Chat conversations in the Claude app count too, once linked to a timer: Chronn sees the open
  conversation (reading and writing) and when Claude is answering. It keeps only the
  conversation's code, never its title or messages.
- Claude Code in the terminal counts too: Windows Terminal, VS Code and WSL. For WSL, link each
  distro under Settings ("Claude Code in WSL"): a small Linux hook writes the events inside the
  distro and Chronn reads them from Windows, so it works with interop turned off. Chronn never
  starts a stopped distro on its own.
- If another program removes Chronn's hooks from Claude Code's settings, on Windows or in a
  distro, the dock says so and offers to reconnect them. With "Reconnect the hooks
  automatically" on (Settings → Claude Code), Chronn puts them back on its own, keeps the other
  program's hooks, and just lets you know.
- Claude accounts: with two or more spaces, Chronn asks once which space an account belongs to,
  showing its name, a masked e-mail and the plan. It keeps only a short digest of the account id.
- "Earlier work": an estimate of the hours of your last 30 days, folder by folder, from Claude Code's
  history. You choose which timer gets each one. It stays out of every total, and you can undo it.
- Reset without deleting: the day's history stays.
- A first setup with starting points (a job, freelancing, study and work, or from scratch), a
  1-minute tour, per-screen help and first-time tips.
- "See how it looks": another window opens with a made-up day, and is erased when you close it.
- English and Portuguese (Brazil), following Windows or chosen in Settings.
- Updates from inside the app: an icon shows up when a new version is out, and one click
  downloads, verifies the signature, installs and reopens.

## Install

Download `Chronn_<version>_x64-setup.exe` from [Releases](../../releases/latest). The installer is not
code-signed yet: Windows shows "Windows protected your PC"; click **More info → Run anyway**.

Data lives in `%USERPROFILE%\.worktimer\`. Uninstalling removes the Claude Code hooks (backing up
`settings.json` first) and keeps your data.

## Build

Requires Rust (stable), Node.js and the Tauri 2 CLI.

    powershell -ExecutionPolicy Bypass -File scripts/preparar-sidecar.ps1
    cargo test --workspace
    cd ui && npm test
    powershell -File scripts/build.ps1

`build.ps1` signs the installer for the updater and expects a private key at
`%USERPROFILE%\.chronn-assinatura\chronn.key`. For your own build, create a key pair with
`cargo tauri signer generate`, save the private key there and put your public key in
`plugins.updater.pubkey` (`src-tauri/tauri.conf.json`).

## License

[CC BY-NC-SA 4.0](LICENSE), with a permission for donations and sponsorships. Use, study and adapt
it for non-commercial purposes, always crediting the author and keeping the same license. For
commercial use, contact the author.

Created by [@eaeniko](https://eaeniko.okin.club) (Nikolai Cinotti).
