import {constants} from 'node:fs';
import {open} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {validateCandidate} from '../app/inbox-candidate.js';
import {validatePng} from './png.js';

// A user provisions this narrowly scoped profile once out of band. The tool
// accepts no endpoint/token argv or environment override; no account key needed.
export async function readProfile(file = join(homedir(),'.config','repfolio-inbox','writer.json')) {
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await handle.stat();
    if (!info.isFile() || (info.mode & 0o777) !== 0o600 || info.uid !== process.getuid() || info.size > 1024) throw new Error('Invalid credential profile');
    const profile = JSON.parse(await handle.readFile('utf8'));
    const origin = new URL(profile.origin);
    if (Object.keys(profile).sort().join(',') !== 'origin,token' || origin.origin!==profile.origin || origin.protocol!=='https:' || !/^[a-f0-9]{64}$/.test(profile.token)) throw new Error('Invalid credential profile');
    return profile;
  } finally { await handle.close(); }
}
export async function prepareCandidate(metadataFile, imageFile) {
  const handle=await open(metadataFile,constants.O_RDONLY | constants.O_NOFOLLOW);
  let meta;
  try {
    if (!(await handle.stat()).isFile() || (await handle.stat()).size>16*1024) throw new Error('Invalid candidate metadata');
    meta=JSON.parse(await handle.readFile('utf8'));
  } finally { await handle.close(); }
  if (!meta || Object.keys(meta).some((key)=>!['version','id','brand','name','model','actions','gym'].includes(key))) throw new Error('Invalid candidate metadata');
  const converted=spawnSync('python3',[fileURLToPath(new URL('./normalize-image.py',import.meta.url)),imageFile],{encoding:null,maxBuffer:400*1024,timeout:20000});
  if (converted.status!==0) throw new Error('Image normalization failed');
  await validatePng(converted.stdout);
  return validateCandidate({...meta,image:{mime:'image/png',base64:converted.stdout.toString('base64')}});
}
export async function publish(candidate,profile) {
  const response=await fetch(`${profile.origin}/v1/items`,{method:'POST',redirect:'error',
    signal:AbortSignal.timeout(30000),headers:{authorization:`Bearer ${profile.token}`,'content-type':'application/json'},body:JSON.stringify(candidate)});
  if (![200,201].includes(response.status)) throw new Error(`Relay rejected submission (${response.status})`);
  const result=await response.json();
  if (result.id!==candidate.id || !Number.isSafeInteger(result.expiresAt) || typeof result.acknowledged!=='boolean') throw new Error('Unverified relay receipt');
  return {id:result.id,expiresAt:result.expiresAt,acknowledged:result.acknowledged};
}
async function main() {
  if(process.argv.length!==4) throw new Error('Usage: node relay/publish.mjs metadata.json selected-image');
  const candidate=await prepareCandidate(process.argv[2],process.argv[3]);
  const profile=await readProfile();
  console.log(JSON.stringify(await publish(candidate,profile)));
}
if(process.argv[1] && fileURLToPath(import.meta.url)===process.argv[1]) main().catch((error)=>{
  // Fixed status/usage only; never log secrets, URLs, image paths, candidate data, or response bodies.
  const message = /^Relay rejected submission \(\d{3}\)$/.test(error.message) ? error.message : 'Submission failed; verify the private profile, selected file, and candidate metadata.';
  console.error(message); process.exitCode=1;
});
