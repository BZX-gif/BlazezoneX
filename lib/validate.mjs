/* Shared form validation for HTTP routes and transactional tournament services. */
import {MODES} from './competition.mjs';

export {MODES};
export const GAME_ROLES=['IGL','Rusher','Sniper','Marksman','Support','Flex'];

export const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};

export const text=(f,k,max,min=1)=>{
 const v=(f.get(k)||'').trim();
 if(v.length<min||v.length>max)fail(`Check ${k.replaceAll('_',' ')}: expected ${min}–${max} characters.`);
 return v;
};

export const num=(f,k,min,max)=>{
 const v=Number(text(f,k,10));
 if(!Number.isInteger(v)||v<min||v>max)fail(`Check ${k.replaceAll('_',' ')}: expected ${min}–${max}.`);
 return v;
};

export const time=(f,k)=>{
 const v=text(f,k,16,16),d=Date.parse(v+'+05:30');
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v)||!Number.isFinite(d))fail('Enter a valid date and time in IST.');
 return d;
};

export const mode=f=>{
 const v=text(f,'mode',8);
 if(!MODES.includes(v))fail('Select a mode.');
 return v;
};

export const link=(f,k,max=200)=>{
 const v=(f.get(k)||'').trim();
 if(!v)return '';
 if(v.length>max||!/^https:\/\/[^\s<>"']+\.[^\s<>"']+/i.test(v))fail('Enter a full link starting with https://');
 return v;
};

export const insta=(f,k='instagram',max=64)=>{
 const v=(f.get(k)||'').trim().replace(/^@/,'');
 if(!v)return '';
 if(v.length>max||!/^[A-Za-z0-9._]+$/.test(v))fail('Instagram handle may use letters, numbers, dots and underscores.');
 return v;
};

export const gameRole=f=>{
 const v=text(f,'game_role',12);
 if(!GAME_ROLES.includes(v))fail('Select your in-game role.');
 return v;
};

export const orgName=f=>{
 const v=text(f,'org_name',60,2);
 if(/[\r\n\t<>]/.test(v))fail('Organizer name must be a single line without angle brackets.');
 return v;
};

export const handle=v=>{
 const h=String(v||'').trim().replace(/^@/,'').toLowerCase();
 return /^[a-z0-9_]{3,24}$/.test(h)?h:'';
};
