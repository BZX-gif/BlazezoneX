import {AsyncLocalStorage} from 'node:async_hooks';
import pg from 'pg';

export function deploymentPool(connectionString){
 const url=new URL(connectionString);
 if([...url.searchParams.keys()].some(k=>/^ssl/i.test(k))) throw new Error('Remove ssl options from DATABASE_URL; TLS is enforced by the app.');
 const pool=new pg.Pool({connectionString,ssl:{rejectUnauthorized:true},max:3,connectionTimeoutMillis:5000,idleTimeoutMillis:10000,allowExitOnIdle:true,
  types:{getTypeParser(oid,format){return oid===20&&format!=='binary'?Number:pg.types.getTypeParser(oid,format);}}});
 pool.on('error',error=>console.error('Idle database connection error:',error.code||error.name));
 return pool;
}

export function makeDatabase(sqlite,pool){
 const context=new AsyncLocalStorage();
 let queue=Promise.resolve();
 const exclusive=async fn=>{
  const previous=queue;let release;queue=new Promise(resolve=>{release=resolve;});
  await previous;try{return await fn();}finally{release();}
 };
 const transaction=async (fn,write)=>{
  if(!pool)return exclusive(async()=>{
   sqlite.exec('BEGIN IMMEDIATE');try{const value=await context.run(sqlite,fn);sqlite.exec('COMMIT');return value;}
   catch(error){sqlite.exec('ROLLBACK');throw error;}
  });
  const client=await pool.connect();let discard=false;
  try{
   await client.query('BEGIN');
   await client.query('SET LOCAL search_path = pg_catalog, blazezonex');
   await client.query("SET LOCAL statement_timeout = '5s'");
   // Serialize the short check-and-write workflows across serverless instances.
   if(write)await client.query('SELECT pg_advisory_xact_lock(764195,1)');
   const value=await context.run(client,fn);await client.query('COMMIT');return value;
  }catch(error){try{await client.query('ROLLBACK');}catch{discard=true;}throw error;}
  finally{client.release(discard);}
 };
 const command=(kind,sql,params)=>{
  const execute=async()=>{
   if(!pool)return sqlite.prepare(sql)[kind](...params);
   let i=0;
   const {rows}=await context.getStore().query(sql.replace(/\?/g,()=>`$${++i}`),params);
   return kind==='get'?rows[0]:rows;
  };
  if(context.getStore())return execute();
  return pool?transaction(execute,false):exclusive(execute);
 };
 return Object.fromEntries(['get','all','run'].map(kind=>[kind,(sql,...params)=>command(kind,sql,params)]).concat([['atomic',fn=>transaction(fn,true)]]));
}
