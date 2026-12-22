import {constants} from 'node:fs';
import {lstat,mkdir,open,link,unlink} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {randomBytes,createHash} from 'node:crypto';

function checkedOrigin(value) {
  const url=new URL(value);
  if(url.origin!==value || url.protocol!=='https:') throw new Error('Expected exact HTTPS origin');
  return value;
}
async function directory(path,privateOnly,create=false) {
  if(create) await mkdir(path,{mode:0o700}).catch(error => {if(error.code!=='EEXIST') throw error;});
  const info=await lstat(path);
  if(!info.isDirectory() || info.uid!==process.getuid() || (info.mode&0o022)!==0 || (privateOnly&&(info.mode&0o777)!==0o700)) throw new Error('Unsafe credential directory');
}
async function profileDirectory(create) {
  // Reject symlinks and directories writable by other users at every controlled boundary.
  const home=homedir();
  await directory(home,false,false);
  const config=join(home,'.config'); await directory(config,false,create);
  const parent=join(config,'repfolio-inbox'); await directory(parent,true,create);
  return parent;
}
export async function readProfile() {
  const parent=await profileDirectory(false);
  const handle=await open(join(parent,'writer.json'),constants.O_RDONLY|constants.O_NOFOLLOW);
  try {
    const info=await handle.stat();
    if(!info.isFile() || (info.mode&0o777)!==0o600 || info.uid!==process.getuid() || info.nlink!==1 || info.size>1024) throw new Error('Invalid credential profile');
    const profile=JSON.parse(await handle.readFile('utf8'));
    checkedOrigin(profile.origin);
    if(Object.keys(profile).sort().join(',')!=='origin,token' || !/^[0-9a-f]{64}$/.test(profile.token)) throw new Error('Invalid credential profile');
    return profile;
  } finally {await handle.close();}
}
export async function enrollWriter(origin) {
  checkedOrigin(origin);
  const parent=await profileDirectory(true);
  const key=randomBytes(32).toString('hex');
  const tempPath=join(parent,'.enroll-'+randomBytes(16).toString('hex'));
  const profilePath=join(parent,'writer.json');
  const handle=await open(tempPath,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
  try {
    try {
      await handle.chmod(0o600);
      await handle.writeFile(JSON.stringify({origin,token:key}));
      await handle.sync();
    } finally {await handle.close();}
    // link is exclusive and atomic: never overwrite an existing writer file or symlink.
    await link(tempPath,profilePath);
  } finally {await unlink(tempPath);}
  return createHash('sha256').update(key).digest('hex');
}
