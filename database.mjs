import {AsyncLocalStorage} from 'node:async_hooks';
import {X509Certificate} from 'node:crypto';
import pg from 'pg';

export function databaseTlsOptions(certificate){
 if(certificate===undefined)return {rejectUnauthorized:true};
 const pem=certificate.trim().replace(/\\n/g,'\n');
 const certs=pem.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g)||[];
 try{
  if(!certs.length||pem.replace(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g,'').trim()||certs.some(cert=>!new X509Certificate(cert).ca))throw new Error();
 }catch{throw new Error('DATABASE_CA_CERT must contain a PEM-encoded database CA certificate or CA bundle.');}
 return {rejectUnauthorized:true,ca:certs};
}

// Applied once in the Postgres startup packet (zero extra round trips). Keeping
// pg_catalog first preserves the hardened search_path for the restricted role.
const SESSION_OPTIONS='-c search_path=pg_catalog,blazezonex -c statement_timeout=5s -c idle_in_transaction_session_timeout=10s';

export function deploymentPool(connectionString,certificate,env=process.env){
 const url=new URL(connectionString);
 if([...url.searchParams.keys()].some(k=>/^ssl/i.test(k))) throw new Error('Remove ssl options from DATABASE_URL; TLS is enforced by the app.');
 const max=Math.max(2,Math.min(20,Number(env.PGPOOL_MAX)||8));
 const pool=new pg.Pool({connectionString,ssl:databaseTlsOptions(certificate),max,
  connectionTimeoutMillis:Number(env.PGPOOL_CONNECT_MS)||5000,
  // Keep connections warm across navigations/invocations instead of paying a
  // cross-region TLS handshake whenever a page is idle for ten seconds.
  idleTimeoutMillis:Number(env.PGPOOL_IDLE_MS)||60000,
  keepAlive:true,keepAliveInitialDelayMillis:30000,
  allowExitOnIdle:true,options:SESSION_OPTIONS,application_name:'blazezonex',
  types:{getTypeParser(oid,format){return oid===20&&format!=='binary'?Number:pg.types.getTypeParser(oid,format);}}});
 pool.on('error',error=>console.error('Idle database connection error:',error.code||error.name));
 return pool;
}

const SESSION_INIT=Symbol('blazezonex.session');
async function initSession(pool,client){
 // Pools created by deploymentPool configure this in the startup packet. Custom
 // pools (PGlite tests, proxies) get a one-time session setup instead.
 if(pool.options?.options?.includes('search_path='))return;
 if(!pool[SESSION_INIT])pool[SESSION_INIT]=(async()=>{
  await client.query('SET search_path = pg_catalog, blazezonex');
  await client.query("SET statement_timeout = '5s'");
 })().catch(error=>{pool[SESSION_INIT]=null;throw error;});
 await pool[SESSION_INIT];
}

export function makeDatabase(sqlite,pool){
 const context=new AsyncLocalStorage();
 let queue=Promise.resolve(),sqliteTx=false;
 const exclusive=async fn=>{
  const previous=queue;let release;queue=new Promise(resolve=>{release=resolve;});
  await previous;try{return await fn();}finally{release();}
 };
 // Standalone Postgres statements (reads AND single writes) execute directly on
 // a pooled client: 1 round trip instead of BEGIN + 2 SETs + query + COMMIT.
 // Each statement is already atomic in Postgres; multi-statement check-and-write
 // workflows still use atomic() with its cross-instance advisory lock.
 const direct=async execute=>{
  const client=await pool.connect();let discard=false;
  try{await initSession(pool,client);return await context.run(client,execute);}
  catch(error){
   discard=Boolean(error?.code&&/^(08|57P01|57P02|57P03)/.test(error.code));
   throw error;
  }finally{client.release(discard);}
 };
 const transaction=async (fn,write)=>{
  if(!pool){
   if(!write)return context.run(sqlite,fn);
   return exclusive(async()=>{
    sqliteTx=true;sqlite.exec('BEGIN IMMEDIATE');
    try{const value=await context.run(sqlite,fn);sqlite.exec('COMMIT');return value;}
    catch(error){sqlite.exec('ROLLBACK');throw error;}
    finally{sqliteTx=false;}
   });
  }
  if(!write)return direct(fn);
  const client=await pool.connect();let discard=false;
  try{
   await initSession(pool,client);
   await client.query('BEGIN');
   // Serialize the short check-and-write workflows across serverless instances.
   await client.query('SELECT pg_advisory_xact_lock(764195,1)');
   const value=await context.run(client,fn);await client.query('COMMIT');return value;
  }catch(error){
   try{await client.query('ROLLBACK');}catch{discard=true;}
   throw error;
  }finally{client.release(discard);}
 };
 const command=(kind,sql,params)=>{
  const execute=async()=>{
   if(!pool)return sqlite.prepare(sql)[kind](...params);
   const client=context.getStore();let i=0;
   const {rows}=await client.query(sql.replace(/\?/g,()=>`$${++i}`),params);
   return kind==='get'?rows[0]:rows;
  };
  if(context.getStore())return execute();
  if(pool)return direct(execute);
  // SQLite reads are synchronous and WAL-safe; only queue behind an open write
  // transaction so a read never observes that connection's uncommitted writes.
  if(kind!=='run'&&!sqliteTx)return execute();
  return exclusive(execute);
 };
 return Object.fromEntries(['get','all','run'].map(kind=>[kind,(sql,...params)=>command(kind,sql,params)]).concat([['atomic',fn=>transaction(fn,true)]]));
}
