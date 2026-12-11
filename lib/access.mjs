/* BlazeZoneX — role capabilities.
   Platform admins are full competitors and hosts in addition to being staff.
   Moderators remain staff-only; organizer approval rules remain unchanged. */

export const hasPlayerAccess=u=>!!u&&(u.role==='player'||u.role==='admin');
export const hasOrganizerAccess=u=>!!u&&(u.role==='organizer'||u.role==='admin');
export const hasStaffAccess=u=>!!u&&(u.role==='moderator'||u.role==='admin');

// Only for trusted, static column names such as "role" or "u.role".
export function playerRoleSql(column='role'){
 if(!/^[a-z_][a-z0-9_]*(?:\.[a-z_][a-z0-9_]*)?$/i.test(column))throw new Error('Invalid role column.');
 return `${column} IN ('player','admin')`;
}
