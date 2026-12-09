import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rootCertificates} from 'node:tls';
import {databaseTlsOptions} from '../database.mjs';

test('database TLS verifies certificates with default or explicitly supplied CA trust',()=>{
 assert.deepEqual(databaseTlsOptions(),{rejectUnauthorized:true});
 const pem=rootCertificates[0];
 assert.deepEqual(databaseTlsOptions(pem.replaceAll('\n','\\n')),{rejectUnauthorized:true,ca:[pem]});
 assert.throws(()=>databaseTlsOptions('not a certificate'),/DATABASE_CA_CERT/);
 assert.throws(()=>databaseTlsOptions(`${pem}\nunexpected content`),/DATABASE_CA_CERT/);
});
