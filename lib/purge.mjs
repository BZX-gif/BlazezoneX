/* Hard-delete cascades: removing an item removes every dependent record and
   any reports pointing at it inside the caller's transaction, so deleted
   content leaves no orphan rows or dangling moderation entries behind. */

export async function purgeMatch({run},mid){
 await run('DELETE FROM results WHERE mid=?',mid);
 await run('DELETE FROM team_results WHERE mid=?',mid);
 await run('DELETE FROM match_rooms WHERE mid=?',mid);
 await run('DELETE FROM matches WHERE id=?',mid);
}

export async function purgeTournament({run},tid){
 await run('DELETE FROM results WHERE mid IN (SELECT id FROM matches WHERE tid=?)',tid);
 await run('DELETE FROM team_results WHERE tid=?',tid);
 await run('DELETE FROM match_rooms WHERE tid=?',tid);
 await run('DELETE FROM matches WHERE tid=?',tid);
 await run('DELETE FROM team_members WHERE tid=?',tid);
 await run('DELETE FROM teams WHERE tid=?',tid);
 await run('DELETE FROM registrations WHERE tid=?',tid);
 await run('DELETE FROM saved_tournaments WHERE tid=?',tid);
 await run('DELETE FROM reports WHERE target=?',`tournament:${tid}`);
 await run('DELETE FROM tournaments WHERE id=?',tid);
}

export async function purgePost({run},postId){
 await run('DELETE FROM reports WHERE target=?',`post:${postId}`);
 await run('DELETE FROM posts WHERE id=?',postId);
}

export async function purgeSquad({run},sid){
 await run('DELETE FROM members WHERE sid=?',sid);
 await run('DELETE FROM reports WHERE target=?',`squad:${sid}`);
 await run('DELETE FROM squads WHERE id=?',sid);
}

/* Best-effort file maintenance after a committed delete on local SQLite:
   reuse/truncate WAL space without VACUUM-locking the database mid-request.
   Deleted pages return to SQLite's freelist and are reused before growing the file. */
export function reclaimSqliteSpace(db){
 if(!db)return;
 try{db.exec('PRAGMA wal_checkpoint(PASSIVE); PRAGMA optimize;');}catch{/* maintenance is best-effort */}
}
