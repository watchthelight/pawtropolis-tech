# Permission Matrix

Who can use what commands.

---

## Contents

- [Role Hierarchy](#role-hierarchy): Staff ranks
- [Commands by Level](#commands-by-permission-level): What each role can do
- [Quick Reference](#quick-reference-card): One-page summary

---

## Role Hierarchy

Roles follow a strict hierarchy. When a permission level says "X+", that means the listed role and every role above it.

| Rank | Role | Role ID | Abbreviation |
|:----:|------|---------|:------------:|
| 1 | ![@Community Founder](https://raw.githubusercontent.com/watchthelight/pawtropolis-tech/main/docs/badges/svg/role-community-founder.svg?v=16335ab2) | `896070888779317254` | CF |
| 2 | ![@Community Manager](https://raw.githubusercontent.com/watchthelight/pawtropolis-tech/main/docs/badges/svg/role-community-manager.svg?v=3d0ff81a) | `1190093021170114680` | CM |
| 3 | ![@Community Development Lead](https://raw.githubusercontent.com/watchthelight/pawtropolis-tech/main/docs/badges/svg/role-community-dev-lead.svg?v=f6b6a801) | `1382242769468260352` | CDL |
| 4 | ![@Senior Administrator](https://raw.githubusercontent.com/watchthelight/pawtropolis-tech/main/docs/badges/svg/role-senior-admin.svg?v=7e274151) | `1420440472169746623` | SA |
| 5 | ![@Administrator](https://raw.githubusercontent.com/watchthelight/pawtropolis-tech/main/docs/badges/svg/role-administrator.svg?v=1c282267) | `896070888779317248` | A |
| 6 | ![@Senior Moderator](https://raw.githubusercontent.com/watchthelight/pawtropolis-tech/main/docs/badges/svg/role-senior-mod.svg?v=e3f969b6) | `1095757038899953774` | SM |
| 7 | ![@Moderator](https://raw.githubusercontent.com/watchthelight/pawtropolis-tech/main/docs/badges/svg/role-moderator.svg?v=a7851845) | `896070888762535975` | M |
| 8 | ![@Junior Moderator](https://raw.githubusercontent.com/watchthelight/pawtropolis-tech/main/docs/badges/svg/role-junior-mod.svg?v=959ede3d) | `896070888762535966` | JM |
| 9 | ![@Gatekeeper](https://raw.githubusercontent.com/watchthelight/pawtropolis-tech/main/docs/badges/svg/role-gatekeeper.svg?v=10e9a595) | `896070888762535969` | GK |
| 10 | ![@Community Staff](https://raw.githubusercontent.com/watchthelight/pawtropolis-tech/main/docs/badges/svg/role-community-staff.svg?v=86013337) | `987662057069482024` | CS |

**Note:** Community Staff (CS) is the broad mod-perm role (ManageMessages, MentionEveryone, ModerateMembers) attached to most staff roles. On its own it does not unlock the gatekeeping commands, which require the Gatekeeper role specifically. The role is named "Community Staff" in Discord. Older code constants and docs may refer to it as `MOD_TEAM` or "Moderation Team"; same role.

The rank-1 role is named **Community Founder** in Discord. It is the role currently held by the server owner (`wwerew0lf`). Older docs called this rank "Server Owner"; the live label is what permission-denied embeds and role mentions render.

---

## Special Bypass Roles

These roles bypass all permission checks and have full access to every command:

| Role | ID | Notes |
|------|-----|-------|
| ![@Server Dev](https://raw.githubusercontent.com/watchthelight/pawtropolis-tech/main/docs/badges/svg/role-server-dev.svg?v=eba7d6c0) | `1120074045883420753` | Staff role with full access |
| Bot Owner | User ID: `697169405422862417` | Hardcoded user ID |

---

## Permission Types

Three permission systems are in use:

### Role-Based Hierarchical ("X+")

**"X+"** means the specified role and all roles above it in the hierarchy.

Example: **"Senior Mod+"** (SM+) includes:
- Senior Moderator, Administrator, Senior Administrator, CDL, Community Manager, Community Founder
- Plus Server Dev and Bot Owner bypass

### Role-Based Explicit ("[X]")

**"[X]"** means only that specific role, regardless of hierarchy.

Example: **"[GK]"** means only the Gatekeeper role can use the command.

### Discord Permission Based

Some commands check Discord's built-in permissions (ManageMessages, ManageRoles, etc.) instead of role hierarchy. These are labeled with the Discord permission name.

---

## Commands by Permission Level

### Public Commands (Anyone)

Commands available to all server members:

| Command | Description |
|---------|-------------|
| `/help` | Interactive help system with category browsing and search |
| `/health` | Check bot status, uptime, and connection health |
| `/art getstatus` | Check progress of your personal art reward |
| `/qotd suggest` | Submit a QOTD question for staff review (1/hour, max 5 pending) |
| `/sample` | Preview UI components for training purposes |
| `/stash` | See the reward items you are holding (art tickets, Byte Tokens) |
| `/redeem` | Take one item out of your stash; the role goes back on you |
| `/usebyte` | Redeem a Byte Token for an XP multiplier |
| `/attendance` | View event attendance stats and leaderboards |

---

### Gatekeeper Only [GK]

Commands restricted to the Gatekeeper role specifically. Higher roles do NOT automatically have access.

| Command | Description |
|---------|-------------|
| `/accept` | Accept an application by short code, user mention, or user ID |
| `/reject` | Reject an application with a reason |
| `/kick` | Kick an applicant from the server |
| `/unclaim` | Release your claim on an application (Admin+ can unclaim anyone's) |
| `/listopen` | View your currently claimed applications |
| `/unblock` | Remove a permanent rejection from a user |

These are locked to Gatekeeper specifically because higher-ranked staff who don't handle applications shouldn't accidentally process them.

---

### Gatekeeper+ (GK and above)

| Command | Description |
|---------|-------------|
| `/search` | Search application history by user (also available to all Staff) |
| `/stats leaderboard` | View ranked list of moderators by application decisions |
| `/stats user @moderator` | View detailed stats for a specific moderator |
| `/qotd queue` | View count of approved and pending QOTD suggestions |
| `/qotd pull` | Pull a random approved QOTD suggestion (marks as used) |

---

### Junior Moderator+ (JM+)

| Command | Description |
|---------|-------------|
| `/flag @user [reason]` | Flag a user as suspicious for staff review |
| `/isitreal` | Analyze images in a message for AI generation |
| "Is It Real?" context menu | Right-click any message to check for AI images |

---

### Moderator+ (M+)

| Command | Description |
|---------|-------------|
| `/movie start` | Start a movie night session |
| `/movie end` | End the current movie night |
| `/movie attendance` | View current attendance for active session |
| `/movie add @user <minutes>` | Add minutes to a user's attendance |
| `/movie credit @user <date> <minutes>` | Credit attendance to a past event |
| `/movie bump @user` | Give a user full qualified credit |
| `/movie resume` | Check status of recovered session after restart |

---

### Senior Moderator+ (SM+)

| Command | Description |
|---------|-------------|
| `/stats activity` | View server activity heatmap with message trends |
| `/skullmode chance:<N>` | Set the odds (1-1000) for random skull reactions |
| `/update activity` | Set bot's Discord activity (Playing, Watching, etc.) |
| `/update status` | Set bot's custom status text |
| `/art all` | View all active artist jobs in the system |
| `/art assign @user` | Assign an art job to a specific artist |

---

### Administrator+ (A+)

| Command | Subcommands | Description |
|---------|-------------|-------------|
| `/config set` | `mod_roles`, `gatekeeper`, `logging`, `flags_channel`, `dadmode`, `skullmode`, etc. | Configure server settings |
| `/config get` | `logging`, `flags`, `movie_config`, `artist_rotation` | View current configuration |
| `/config view` |  | Overview of all settings |
| `/config set-advanced` | `flags_threshold`, `reapply_cooldown`, `min_account_age`, etc. | Advanced configuration |
| `/config artist` | `rotation`, `ignored_users` | Artist rotation configuration |
| `/config movie` | `threshold` | Movie night settings |
| `/config poke` | `add-category`, `remove-category`, `list` | Poke system config |
| `/config art-cleanup` | `add-channel`, `remove-channel`, `list` | Art channels in which a member keeps only their newest post |
| `/art leaderboard` |  | View artist statistics |
| `/audit members` |  | Scan server for suspicious bot accounts |
| `/audit nsfw` |  | Scan all member avatars for NSFW content |
| `/audit security` |  | Generate server permission/security documentation |
| `/audit acknowledge` |  | Acknowledge a security finding |
| `/audit unacknowledge` |  | Remove acknowledgment from a finding |

---

### Senior Administrator+ (SA+)

| Command | Description |
|---------|-------------|
| `/panic on` | Enable emergency mode (stops all role automation) |
| `/panic off` | Disable emergency mode |
| `/panic status` | Check current panic mode state |
| `/stats export` | Export all moderator metrics as CSV |
| `/stats reset` | Clear and rebuild statistics (password required) |
| `/config isitreal` | Configure AI detection API keys |
| `/config toggleapis` | Toggle API services on/off |
| `/review-set-notify-config` | Configure forum notifications |
| `/review-get-notify-config` | View notification settings |

---

### Community Manager+ (CM+)

| Command | Description |
|---------|-------------|
| `/gate setup` | Initialize guild gate configuration |
| `/gate reset` | Reset ALL application data (destructive) |
| `/gate status` | View application statistics |
| `/gate config` | View gate configuration |
| `/gate welcome` | Configure welcome messages |
| `/gate set-questions` | Set application questions |
| `/update banner` | Update bot's profile banner |
| `/update avatar` | Update bot's avatar image |
| `/backfill` | Rebuild historical activity data |

---

### Bot Owner / Server Dev Only

Commands restricted to Server Dev role or Bot Owner user ID only:

| Command | Description |
|---------|-------------|
| `/database check` | Run database integrity checks |
| `/database recover` | Attempt to recover corrupted data |
| `/poke @user` | Ping a user across multiple category channels |

---

### Bot Owner Only

Restricted to the user IDs in the `OWNER_IDS` environment variable. The check runs inside the command handler, and the Server Dev bypass does not apply:

| Command | Description |
|---------|-------------|
| `/investigate-artist` | Private advisory review of a 2D artist verification ticket. Never approves, denies or changes roles |
| `/service-keys status` | Which outside services have an API key. Never shows a key |
| `/service-keys set` | Enter a key in a private form. Stored only if the service accepts it. The form checks the owner list again when it is submitted |
| `/service-keys clear` | Remove a stored key |
| `/service-keys test` | Try the stored keys against their services |

---

### Discord Permission Based

These check Discord's built-in permissions instead of role hierarchy:

| Command | Discord Permission | Description |
|---------|-------------------|-------------|
| `/send` | ManageMessages | Post an anonymous message as the bot |
| `/purge` | ManageMessages + (Mod roles OR ManageGuild OR Reviewer) + Password | Bulk delete messages (up to 10,000 in one run; messages older than 14 days are deleted one by one). The staff check runs in the handler, before the password is looked at |
| `/roles` | ManageRoles | Configure role automation mappings |
| `/artistqueue` | ManageRoles | Manage the artist rotation queue |
| `/redeemreward` | Junior Mod+ OR Ambassador Role OR ManageRoles | Assign an art reward to a user |
| `/report` | Ambassador Role OR Gatekeeper+ | Report content violations with evidence |
| `/resetdata` | ManageGuild + Password | Reset metrics data from now forward |
| `/resetprofile` | ManageGuild + Password | Clear a member reward history so it can be earned again |
| `/review-set-listopen-output` | ManageGuild | Configure listopen visibility |
| `/modmail` | Mod roles OR ManageGuild OR Reviewer | Close or reopen modmail threads |
| `/age` | Mod roles OR ManageGuild OR Reviewer | Show the age a user gave in their application. Only the caller sees the reply |
| `/stats history` | Administrator | View detailed mod action history |
| `/stats approval-rate` | Staff | Server-wide approval analytics |

---

### Server Artist Role

Commands for the Server Artist functional role (`896070888749940770`):

| Command | Description |
|---------|-------------|
| `/art jobs` | View your active art jobs |
| `/art bump @recipient` | Update job status/progress |
| `/art finish @recipient` | Mark a job as complete |
| `/art view @recipient` | View details of a specific job |

**Note:** Administrator+ can also access these commands for management purposes. Server Artists also receive dashboard "viewer" tier access.

---

### Event Roles

The `/event` command accepts two special roles in addition to the Moderator+ hierarchy:

| Role | ID | Access |
|------|----|--------|
| ![@Event Host](https://raw.githubusercontent.com/watchthelight/pawtropolis-tech/main/docs/badges/svg/role-event-host.svg?v=1274c550) | `1243805450835853383` | `/event movie`, `/event game` |
| ![@Events Manager](https://raw.githubusercontent.com/watchthelight/pawtropolis-tech/main/docs/badges/svg/role-events-manager.svg?v=9e9be662) | `1243805681904259124` | `/event movie`, `/event game` |

---

## Review Card Buttons

All application review card buttons require **Gatekeeper [GK]** role specifically:

| Button | Action |
|--------|--------|
| Claim Application | Claim the application for review |
| Accept | Accept and grant member role |
| Reject | Reject with reason (opens modal) |
| Perm Reject | Permanently reject (opens modal) |
| Kick | Remove from server (opens modal) |
| Unclaim | Release your claim (requires confirmation) |
| Modmail | Open modmail thread with applicant |
| Copy UID | Copy user ID to clipboard |
| Ping | Mention the applicant in channel |

### QOTD Review Buttons

QOTD suggestion review buttons require **Gatekeeper+ (GK+)**:

| Button | Action |
|--------|--------|
| Approve | Approve the QOTD suggestion (DMs the suggester) |
| Reject | Reject with reason (opens modal, DMs the suggester) |

---

## Permission Denied Messages

When a user lacks permission, they see an ephemeral embed showing what role they need:

### Example: Command requires hierarchy (SM+)

```
Permission Denied

Command: /stats activity

This command views the server activity heatmap with message trends.

You need one of:
  Senior Moderator or above
    @Senior Moderator
    @Administrator
    @Senior Administrator
    @Community Development Lead
    @Community Manager
    @Community Founder

Trace: A1B2C3D4
```

### Example: Command requires specific role [GK]

```
Permission Denied

Command: /accept

This command approves an application by short code, user mention, or user ID.

You need one of:
  @Gatekeeper (Gatekeeper)

Trace: E5F6G7H8
```

### Example: Owner-only command

```
Permission Denied

Command: /database

This command performs database diagnostics and recovery.

You need one of:
  Bot Owner or Server Dev

Trace: I9J0K1L2
```

---

## Technical Reference

### Source Files

| File | Purpose |
|------|---------|
| `src/lib/roles.ts` | Role constants, hierarchy, and permission helpers |
| `src/lib/config.ts` | Permission check functions (`requireMinRole`, `requireGatekeeper`, etc.) |
| `src/lib/permissionCard.ts` | Permission denied embed generation |

### Permission Check Functions

```typescript
// Hierarchical check - requires role X or higher
requireMinRole(interaction, ROLE_IDS.SENIOR_MOD, options)

// Exact role check - requires specific role(s) only
requireExactRoles(interaction, [ROLE_IDS.GATEKEEPER], options)

// Convenience functions
requireGatekeeper(interaction, commandName, description)
requireOwnerOnly(interaction, commandName, description)
requireArtist(interaction, commandName, description)
```

### Bypass Logic

Bypass conditions are checked before anything else:

1. **Bot Owner check**: If `userId === "697169405422862417"`, always pass
2. **Server Dev check**: If member has role `1120074045883420753`, always pass
3. **Then** apply the specific permission check

---

## Quick Reference Card

| Level | Notation | Example Commands |
|-------|----------|------------------|
| Public | Anyone | `/help`, `/health`, `/qotd suggest`, `/verify` |
| Gatekeeper | [GK] | `/accept`, `/reject`, `/kick`, `/welcomebatch` |
| Gatekeeper+ | GK+ | `/search`, `/stats leaderboard`, `/qotd queue`, `/qotd pull` |
| Junior Mod+ | JM+ | `/flag`, `/isitreal` |
| Moderator+ | M+ | `/movie`, `/event`, `/cleanup` |
| Senior Mod+ | SM+ | `/stats activity`, `/skullmode` |
| Administrator+ | A+ | `/config`, `/audit`, `/restoreroles` |
| Senior Admin+ | SA+ | `/panic`, `/stats export/reset` |
| Community Manager+ | CM+ | `/backfill`, `/gate setup`, `/admin-migrate-unverified` |
| Bot Owner / Server Dev | [BO/SD] | `/database`, `/poke`, `/testidea`, `/test`, `/developer` |
| Bot Owner | [BO] | `/investigate-artist`, `/service-keys` |
| Discord Perm | ManageMessages | `/send`, `/closeticket` |
| Hybrid | ManageMessages AND staff (mod roles, ManageGuild or reviewer) AND password | `/purge` |
| Discord Perm | ManageGuild | `/postticketpanel`, `/review-set-listopen-output` |
| Discord Perm | ManageRoles | `/roles`, `/artistqueue`, `/assignticket` |
| Discord Perm | Administrator | `/review-set-notify-config`, `/review-get-notify-config` |
| Hybrid | ManageRoles OR Ambassador | `/assignticket` |
| Hybrid | Junior Mod+ OR Ambassador OR ManageRoles | `/redeemreward` |
| Hybrid | Ambassador OR Mod Team | `/closeticket` |
| Hybrid | Ambassador OR Gatekeeper+ | `/report` |

---

## See Also

### Tier-Specific Guides
- [Gatekeeper Guide](GATEKEEPER-GUIDE.md): Gate system permissions
- [Moderator Guide](MODERATOR-GUIDE.md): Event management permissions
- [Admin Guide](ADMIN-GUIDE.md): Configuration and audit permissions
- [Leadership Guide](LEADERSHIP-GUIDE.md): Server-wide management permissions

### Reference Documentation
- [BOT-HANDBOOK.md](BOT-HANDBOOK.md): Complete command reference
- [MOD-HANDBOOK.md](MOD-HANDBOOK.md): Staff policies and escalation
- [ROLES.md](internal-info/ROLES.md): Server role IDs

### Navigation
- [Bot Handbook](BOT-HANDBOOK.md): Start here for all docs
- [CHANGELOG.md](../CHANGELOG.md): Version history
