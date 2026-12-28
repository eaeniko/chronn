# Changelog

Versions follow MAJOR.MINOR.PATCH. Before 1.0: MINOR goes up when something new ships, PATCH when
there are only fixes.

## [0.7.6] - 2026-12-28

### Added
- The first setup offers four starting points: a job, freelancing with clients, study and work, or
  from scratch. Each one fills in the form, and you change what you want before anything is created.
- "Earlier work": Chronn estimates the hours of the last 30 days from Claude Code's history, folder
  by folder, and you choose which timer gets each one. It is in the first setup and in Settings →
  Connections. The estimate stays out of every total, and you can undo it.
- "See how it looks", on the welcome screen, and "See it with sample data", in the ? menu: another
  window opens with a made-up day. Nothing in it is yours, and it is erased when you close it.

### Changed
- The welcome screen says what Chronn counts (only what you allow), what it doesn't collect, and
  where to read its code.

## [0.7.5] - 2026-12-28

### Added
- Playing with a gamepad counts as use: with a linked program in focus, the timer no longer pauses
  because the mouse is still. Put the gamepad down and it pauses as usual.
- Settings → Programs and sites → "Sites and programs that count even without the mouse or
  keyboard", for videos, courses and games: with one of these in focus, the timer keeps going.
  After 30 minutes, 1 hour or 2 hours without touching anything, it pauses, and the time up to
  then stays counted.
- Settings → Groups and rules → Spaces → "Counts in the total": turn it off for a space such as
  "Leisure", and its time shows separately, outside the day's total.
- The dock hides while a program is full screen on its monitor, and comes back when you leave. You
  can turn this off in Settings → Dock.

### Fixed
- The dock no longer blinks every few seconds while Claude controls your screen. Claude minimizes the
  windows you did not allow, and Chronn kept bringing the dock back. Now it waits up to a minute
  between tries, and comes back soon after Claude is done.

## [0.7.4] - 2026-12-25

### Added
- Put your timers and groups in the order you want. On the Dashboard, a handle shows up on the left
  when you point at a timer or a group: drag it, and a line shows where it will land.
- Drop a timer on another group of the same space to move it there, with "Undo".
- Without the mouse: "Move up" and "Move down" in the ⋯ menu, or Alt+↑ and Alt+↓ on the selected
  timer or group.
- Settings → Dashboard → "Timer order": "Mine", or "Last used", which puts the timer you used
  last at the top of each group. Your own order is kept for when you switch back.

### Changed
- A new timer or group goes to the top of the list, and so does one you move to another group or space.

## [0.7.3] - 2026-12-25

### Fixed
- Time is no longer lost when the data file cannot be written for a while (another program holding
  it, a full disk). The changes wait and are saved in order.
- A Claude conversation you resume after more than 7 days keeps the timer you chose. Answering
  "Which timer should count it?" no longer moves hours that are already in another timer.
- Every click on the buttons of the main window works, even if the screen updates while you press.
- With the keyboard, a new question no longer moves the focus to a different answer.
- Restoring a backup keeps Claude Code on WSL connected, and your windows where they are.
- Removing the rule of a program in use, and then picking another timer for it, no longer counts
  the same time twice.
- Claude Code events are no longer lost when they are very large or arrive while the queue is being
  cleaned.
- Rules and "Never count" work for sites with "_" in the name.
- "Take the tour" opens the tour at the end of the first setup.
- About shows a new version as soon as the daily check finds it.

### Changed
- Errors while counting and in the automatic backups are written to `avisos.log`, in the data
  folder, with a size limit. It never has conversation text or window titles.
- File Explorer and PowerShell are opened by their full Windows path.

## [0.7.2] - 2026-12-25

### Added
- The collapsed dock follows the space you choose: it shows only the timers of that space, next to
  its total. With "All", it shows every timer, as before.
- Switch spaces without opening the dock. With two or more spaces, click the colored square next to
  today's total and pick one, with the mouse or the keyboard.
- The square shows a number when timers in other spaces are running or waiting for you. Its tooltip
  and the menu say which spaces.

### Changed
- In the column dock, the bar reads like a timer line: the space with its name on the left, and
  today's total on the right, above the timers' times. With Initials, the times are on the right too.

## [0.7.1] - 2026-12-24

### Added
- The collapsed dock can be a column: one timer per line, with what each one is doing written out.
  It is in Settings → Dock, "Collapsed dock shape" (Row by default). The bar with today's total
  stays on the edge of the screen, and the timers grow away from it.
- A smaller dock, with "What the collapsed dock shows". Initials replaces each name with 2 or 3
  letters. Total only leaves today's total and a sign of what is running and waiting for you.
- Each timer can have its own initials, up to 3 letters or an emoji, when you create or edit it.

### Fixed
- The dock no longer drifts when it sits near the middle of the screen and timers come and go.
- The "New Claude session" question fits in the expanded dock. It only scrolls when you tick the
  option that applies to the whole folder.
- Undoing a program or site rule on the dock updates the open Settings right away.

## [0.7.0] - 2026-12-24

### Added
- Link a program or a site to a timer. The timer counts on its own while that program or site has
  the focus and you are using the PC. It pauses 5 seconds after you leave, and the row says
  "using Blender".
- ⏸ holds the rule until you leave the program, and ■ until the end of the day. The rule waits
  while you read a Claude conversation. Time that overlaps in the same timer counts once.
- "New program" and "New site" questions on the dock: "Which timer should count?" after 1 minute
  of use in a row (30 seconds, 2 minutes or never in Settings). Each program asks only once, and
  a browser is one program. Choosing a timer counts from the start of that use. There is no
  question in full screen, with a manual ▶ running or while Chronn recognizes a Claude
  conversation.
- The expanded dock and the main window show what has the focus now when it does not count, with
  a "Link" button.
- Editing a timer has "Programs and sites for this timer", with a list of the open programs.
  Settings → Programs and sites lists every link and what never counts.

### Privacy
- For now, Chronn reads the site only in Microsoft Edge. Its InPrivate windows never count or
  show up. In other browsers, it counts the whole browser, like any program.
- Chronn keeps only the program or the site you choose and the names of the programs it already
  asked about, never the page address or the window title. Everything stays on your PC.

## [0.6.9] - 2026-12-17

### Added
- Settings → Dock has a "Dock size" (Normal, Large or Larger) for the whole dock, collapsed and
  expanded, and its notices.
- "Timers on the collapsed dock" goes from 1 to 6 (4 by default). Running timers come first, and
  the rest show as "+1 running" or "+1 waiting".
- "Show ■ (end) on the dock" (on by default). When off, ■ leaves the dock and stays in the app.

### Fixed
- When Windows moves the dock on its own, the dock goes back to the place you chose within about
  5 seconds. A place Windows moved it to never becomes your choice.
  If Windows insists 3 times in 10 minutes, Chronn stops fighting until you drag the dock, use
  "Bring the dock here" or 10 minutes pass.
- A running timer beyond the collapsed dock's limit no longer disappears without a sign: the
  "+N" counts running timers too.

## [0.6.8] - 2026-12-16

### Changed
- The top of the main window is shorter, in two lines. The day total is large on the right, with
  the date and the real time below it. The spaces work as a filter, each with its own total, and
  "Reset all" moved into the ⋯ at the end of the second line.
- The Panel is a list: one short row per timer, with the times lined up in a column. The space
  header is gone; under "All", each group shows a small square in its space's color.
- The actions of a row (meeting, stop and ⋯) appear on hover, with the keyboard and on touch, and
  stay visible on a running or selected row. A row shows the meeting and "waiting for you"
  together.
- The timeline sits below the list, shows up to 5 timers and scrolls inside. It shrinks in a
  short window.
- The "Which timer?" question fits on one line, with a bell. The timer panel's clock is now
  smaller than the day total.
- Settings has a one-line header with "← Back", and the list on the left marks the section you
  are looking at. Long help texts show one sentence and a "Learn more" with the rest.
- Buttons that wait for the app turn off at once and, after a moment, show "Saving…",
  "Deleting…" or "Archiving…" with a small spinner. While the app opens, it shows the shape of
  the rows.
- Empty screens (Panel, Cards, Focus, an empty group, the timeline) explain what goes there and
  have "+ New timer" right there. Cards no longer say "no card yet".
- Dialogs, the view switch, the Undo bar, an answered question and the expanded dock move with
  short fades. Nothing moves when "reduce motion" is on in Windows.
- In "Link to a timer" and "Link a session", screen readers read the lists as options, the first
  result is marked as you type, and Enter only creates a new timer when nothing matches or when
  you picked "+ New timer". A folder search treats `\` and `/` the same.
- The space tabs of the main window work with the arrow keys, Home and End, like the dock's.

## [0.6.7] - 2026-12-16

### Added
- Anonymous copy count: once a week and on each new version, Chronn downloads an empty file from
  GitHub, and the download counts show how many copies are in use. Nothing identifies you or your
  copy. Turn it off in Settings → About ("Count this copy (anonymous)").
- Nothing is counted before you answer a one-time notice on the dock: "Got it" or "Turn off the
  count". With the update check off, nothing goes out.

### Changed
- Restoring a backup keeps this PC's choices for the update check and the copy count, so an old
  backup never turns them back on.

## [0.6.6] - 2026-12-15

### Changed
- The expanded dock has a tab for each space, plus "All", when you have two or more spaces. The
  dock remembers its tab on its own, apart from the main window. A tab for another space shows a
  number when something there is running (green) or waiting for you (coral).
- The dock total follows the tab: on a space's tab, the expanded total and "today" on the
  collapsed dock count only that space, with a small square in the space's color.
- A "Recent" strip at the top of the expanded dock shows up to 3 timers: the ones running and the
  ones you used last, from any day. It appears when a tab has 6 timers or more; the groups stay
  below as before.
- "Pause all" on the dock still pauses every space, and its tip says how many run outside the
  tab.

## [0.6.5] - 2026-12-15

### Changed
- "Link to a timer" and "Link a session" start with the space you are in, marked "you're here"
  or "this session's account", and both lists have a search box that works from the keyboard
  (↑/↓, Enter, Esc). When nothing matches, "+ New timer “gym”" opens a new timer with that name.
- A stopped session shows when it was last active ("stopped · 2 h ago"), so two sessions with
  the same name are easy to tell apart.
- "Always for this folder" sits above the buttons, so you see it before you choose.
- Under a minute, the collapsed dock shows seconds ("42 s") instead of "0:00".
- The collapsed dock buttons setting has a visible title, and "Log the day" leaves the top bar
  until it can actually post.
- The timer panel shows the Zoho block only when a card is linked, and the big clock uses the
  same format as the card.
- Clearer words across the app, in both languages: "session" everywhere (only the Chat keeps
  "conversation"), "adjust +15 min", "linked by you", "Opened in", "counting since 00:00", and
  "Reset. Nothing was deleted."

### Fixed
- The keyboard focus ring is no longer cut off at the edges of lists.

## [0.6.4] - 2026-12-15

### Changed
- A new look. A graphite palette where coral only marks "waiting for you" and the line for
  now, with every text readable in both themes. New timers no longer start orange; existing
  ones keep their color.
- Text is never smaller than 12 px, buttons use one set of drawn icons, and scrollbars are thin.
- The collapsed dock is a single line, the same height at 100%, 125% and 150%. Each timer shows
  a badge with what it is doing (filled when running, outlined when stopped); only "waiting for
  you" has text, with ▶ and ■ side by side. The expanded dock opens a bit larger, and in the
  light theme the dock has a slightly darker border.
- "Count" on "You were away" counts only the time away, even when you answer hours later, and
  shows how much ("Count 26 min"). The same goes for "Chronn was closed".
- Updates: the check gives up after 20 seconds and the download after 5 minutes, and while the
  app is open it looks for a new version every 24 hours. With updates off, nothing goes to the
  internet.

### Fixed
- A timer's total no longer grows by itself with nothing running.
- The app no longer freezes while it reads a folder for a new-session question; network folders
  are never read.
- When your data can't be opened, Chronn says why (open in another program, damaged, disk
  full…) and offers to open the backups folder, instead of closing without a word.
- A click on the dock always registers.
- With the PC asleep, ▶ stops at your last activity instead of up to 10 minutes later, and sleep
  past midnight no longer counts.
- Changing the time the day turns over no longer adds or drops time; the new time applies from
  the next turnover.
- An event with an impossible time no longer stalls Chronn, and a clock that jumps back no longer
  freezes sessions.
- Reopening Chronn (after an update, for example) during a long Claude command keeps Claude
  working, with no gap.
- Terminal session names are read much faster from very long conversations.

## [0.6.3] - 2026-12-14

### Added
- Background work counts. When Claude ends its turn with a subagent or a command still running
  in the background, the timer keeps counting until the task is done and Claude has used its
  result; the dock shows "task running". Dev servers and watchers (`npm run dev`, `vite`,
  `--watch`…) don't count, and other commands count for up to 30 minutes.
- "Reconnect the hooks automatically" (Settings → Claude Code). When another program removes
  Chronn's hooks from `settings.json`, on Windows or in a connected WSL distro, the dock tells
  you and offers "Reconnect" or "Always reconnect automatically". With the option on, Chronn
  puts them back within seconds, keeps the other programs' hooks, and just lets you know.
- A new icon, the Island, in the app, the installer, the title bar and the tray, with the small
  sizes drawn by hand. The tray shows three states: stopped, running and your turn.

### Changed
- The dock now warns when the hooks leave `settings.json` (before, only the main window did).
- The "reading in the Claude app isn't working" warning shows up after 5 minutes of use instead
  of 30, and it stays after you reopen Chronn.
- A background task that finishes no longer undoes your ⏸ or ■.

### Fixed
- Reading and typing in the Claude app stopped counting after Chronn had been open for hours.
  Reading now recovers on its own.
- Chat signals use the visible Claude window (the app now has a second, hidden one).
- Time with the PC asleep no longer counts as background work.

## [0.6.2] - 2026-11-28

### Added
- "Day total" in Settings: show the sum of the timers (what you log), the real time (an hour
  two timers ran together counts once) or both. With "Both", the header shows the sum with the
  real time beside it.
- Settings → Archived: unarchive timers and groups, or delete them. Deleting a timer with hours
  asks for its name and makes a backup first; deleting a group lets you keep its timers.
- Archiving a timer asks what to do with what still counts in it: move it to another timer, or
  stop counting it.
- "Stop the ▶ when Claude finishes and you leave the conversation", off by default.
- Settings → Claude Code shows whether reading in the Claude app is working.
- The tray has "Bring the dock here", which brings the dock to the monitor where your mouse is.

### Changed
- One ▶ at a time: pressing ▶ on a timer pauses the ▶ on the other one (Claude keeps counting
  in both). The manual label is now "▶ on".
- A timer card shows "since yesterday" when its time includes earlier days.
- The dock can sit over the taskbar, and it stays where you dragged it.

### Fixed
- An archived timer no longer receives time, and it no longer vanishes from the screen while it
  still counted.
- The dock no longer jumps to another monitor or up from the taskbar, and comes back when it
  falls behind the taskbar, after the monitors sleep or on another virtual desktop.
- The main window opens where you left it (maximized, if it was).
- After `/exit` in a terminal, that window no longer counts as reading the closed session, and
  reading by window stops an hour after Claude finishes.
- Reading in the Claude app sticks to the innermost conversation and keeps the last one known
  when the check is slow.

## [0.6.1] - 2026-11-23

This release also brings 0.6.0, which wasn't released on its own: Claude Code in WSL, reading in
the terminal by window, and Claude accounts linked to a space.

### Fixed
- Terminal sessions (Windows and WSL) now show their name: without a name you gave, Chronn uses
  the title Claude Code generates for the session.
- Terminal sessions now know their Claude account, read from the session itself. Chronn still
  keeps only a short digest of the account id, never the id.
- Accounts now say which one they are: the name, a masked e-mail and the plan
  ("Ana · an•••@example.com · Pro"), in "Which space is this account in?" and under Settings.
- The dock no longer swaps one timer for another: a session you were just reading stays in the
  dock as "waiting for you" while you read another one.
- Events from WSL arrive in about 2 seconds during a session (they could take over 30 seconds).
- "Connect" also works on a stopped distro: Chronn starts it only when you click. The WSL section
  under Settings now updates on its own while Settings is open.
- "Always for this folder" warns when the folder is your user folder or holds several projects,
  and tells you to open `claude` inside the project's folder instead.
- If another program rewrites a distro's Claude Code settings without Chronn's hooks, Settings
  and the main window now say so, with "Connect again". It shows the exact change first and
  keeps everything else in the file.

### Known limits
- With the distro stopped, its last events wait in its queue until it runs again.

## [0.6.0] - 2026-11-22

### Added
- Claude Code in WSL now counts. Under Settings, "Claude Code in WSL" lists your distros: link
  one and Chronn shows the exact change to that distro's Claude Code settings first. A small
  Linux hook writes the events inside the distro, and Chronn reads them from Windows, so nothing
  in Linux needs to run Windows programs (it works with interop turned off). Chronn never wakes
  a distro that isn't running.
- Reading in the terminal without the session name in the title: when you send a message from
  Windows Terminal or VS Code, Chronn remembers that window (in memory only) and counts the time
  you spend in it as reading that session.
- Claude accounts: with two or more spaces, Chronn asks once which space a new Claude account
  belongs to. "Link a session" then lists the sessions of the timer's space first and folds the
  others under "Other accounts". Chronn keeps only a short digest of the account id, never the
  id. Manage them under Settings, "Claude accounts".

## [0.5.0] - 2026-11-21

### Added
- Chat conversations in the Claude app now count, like Claude Code sessions: Chronn sees which
  conversation is open, shows "reading" and "writing", and notices when Claude is answering (by
  the "Stop response" button and the "Running" mark in the sidebar). Link a conversation to a
  timer like any session. Chronn keeps only the conversation's code, never its title: after
  Chronn restarts, a linked conversation shows as "Chat conversation" until you open it again.
- The "Which timer should count it?" question is bigger and clearer: the session name, where it
  comes from (Claude app, terminal, VS Code or Chat) and its folder, each with a label.

### Changed
- The main button links only this session. To make every new session in a folder count on its
  own, tick "Always for this folder" and pick the folder, from where the session started to
  where it is now.
- "writing" shows only after you type something (the send button is active), not as soon as a
  conversation opens.
- The list of sessions to link shows the free ones first and the linked ones last, with where
  each one comes from.

## [0.4.1] - 2026-11-20

### Changed
- No visible changes. This release checks the in-app updater from start to finish: if you have
  0.4.0, Chronn should offer this version, install it and reopen on its own.

## [0.4.0] - 2026-11-20

First alpha release.

### Added
- English and Portuguese (Brazil). Settings → Language: System (default), Português (Brasil) or
  English. Changes apply right away in every window, the dock and the tray. The installer
  follows the Windows language.
- Updates from inside the app. Once a day, when it opens, Chronn asks GitHub for a new version
  (the only time it uses the internet; turn it off in Settings → About). When one is out, an
  icon shows in the header: one click downloads it, checks its signature, installs and reopens.
  Settings → About also has "Check for updates".
- Rename a group straight from its ⋯ menu.
- Settings → Dock: how the collapsed dock shows a timer's space (only the timer's color, the
  space name as text, or the space color).
- "alpha" next to the version in Settings → About and in the tray.

### Changed
- The collapsed dock shows a single dot per timer; the space is in the dot's tooltip.
- Dates and durations follow the language.

## [0.3.1] - 2026-11-20

### Changed
- Header, first row: "+ New" is now the main button, next to "Log the day" (coming soon), Help and
  Settings, all on the left. The day total stands alone on the right.
- Header, second row: a screens menu (Panel, Focus, Cards, Timeline) with the current screen
  checked, then the space tabs. "N running", "Pause all" and "Reset all" become quiet text buttons
  on the right.
- On narrow windows the header compacts step by step instead of cutting or overlapping.
- Small menus work with the arrow keys, Home and End, and show a visible focus outline.

### Added
- A tour step that shows the screens menu.

## [0.3.0] - 2026-11-20

### Added
- Move a timer or a group to another space (from the ⋯ menu or the timer's Group field, now
  grouped by space). Totals follow; Undo for 10 s.
- Settings → Appearance: Light, Dark or System (default).
- Settings → Panel: show or hide the timeline on the Panel; it also collapses like a group.

### Changed
- New two-row header: big day total and date on the right, navigation, space tabs and actions on
  the second row, and a prominent "+ New" button.
- Focus view lists every activity of the timer.
- Selectors always keep the current value, even when it is archived.

## [0.2.0] - 2026-11-20

### Added
- Spaces above groups (for example Work and Personal), shown as tabs once there are two or more,
  with an "All" tab. Day total, "Pause all" and "Reset all" follow the open tab.
- A single "+ New" button (or the N key) to create a timer, group or space; a timer created without
  a group goes to "No group".
- Choose which activities show in each timer's panel. A hidden activity with time, or running,
  still shows.
- Reset a single activity (for example only Meeting) from the timer's reset menu.

### Changed
- The timer panel lists every non-archived activity, including Study.
- Long tooltips wrap into lines instead of being cut at the screen edge.
- A running timer is never hidden, even inside an archived group or space.

### Removed
- Import from the previous internal version.

## [0.1.0] - 2026-11-20

First public version.

### Added
- Groups and timers with play, pause, stop and activities (Work, Meeting, Study).
- Dock always in view (or only when there is a question), with notices in their own window.
- Claude Code connection through hooks: a conversation counts in its folder's timer; a new one asks.
- Recent projects: first-run setup finds the folders where Claude Code worked.
- Pause on inactivity, "waiting for you" and "background" reminders.
- Reset a timer, a single activity or all of them, without deleting history.
- First-run setup, essential and full tours, per-screen help and tips.
- Automatic backups and restore.
