/**
 * One stable key per person for <Avatar id>, so a player's colour is the same
 * on the table, in the lobby, in active rooms, in history and in the profile.
 * Humans: their account id. Bots: their display name (bots have no account).
 */
export function avatarKey(p: { user_id?: string | null; is_bot?: boolean; name: string } | null | undefined, fallback = '?'): string {
  if (!p) return fallback
  if (p.user_id) return p.user_id
  return `bot:${p.name}`
}
