/* BlazeZoneX — Victor Kane, the Arena Enforcer.
   When an admin bans an account, Victor takes over every screen: a full-screen
   red-lightning ban notice naming the banned account. The notice is stored once
   (ban_notices table, pruned to the newest BAN_NOTICE_KEEP rows on every ban),
   so Supabase storage stays tiny, and the portrait is a single shared PNG that
   every browser caches — nothing is uploaded per ban. Pure data + the ego-line
   picker shared by the server and the tests. */

export const BAN_NOTICE_KEEP=25;
export const ANNOUNCEMENT_KEEP=25;

export const BAN_ENFORCER={
 id:'victor',
 name:'Victor Kane',
 role:'Arena Enforcer',
 image:'host-victor.png',
 announceImage:'host-victor-announce.png',
 announceAlt:'Victor Kane presenting an announcement with an open palm',
 alt:'Victor Kane, the Arena Enforcer, in a black suit with his arms crossed',
 lines:[
  'Rules are for players. I am the rule.',
  "{name} broke the arena law. I simply broke the login.",
  'Ban hammer? Please — I call it justice in a suit.',
  'Mercy has an off switch in this arena. Mine.',
  'Case closed. Account erased. Next.',
  "I don't raise my voice. The lightning does it for me.",
 ],
};

/** The enforcer's ego line for a notice: stable per notice id, name-filled. */
export function banLineFor(notice){
 const lines=BAN_ENFORCER.lines;
 const raw=lines[Math.abs(Number(notice?.id)||0)%lines.length];
 return raw.split('{name}').join(String(notice?.name||'This account'));
}
