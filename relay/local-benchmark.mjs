// Disposable workerd benchmark, measuring dispatch wall time rather than CPU billing time.
import {mkdtemp,stat,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {createHarness} from './local-smoke.mjs';
import assert from 'node:assert/strict';
const dir=await mkdtemp(join(tmpdir(),'repfolio-inbox-bench-'));
let harness;
try {
  const image=join(dir,'synthetic-noise.png');
  execFileSync('python3',['-c',"import random,sys; from PIL import Image; Image.frombytes('RGB',(300,300),random.Random(42).randbytes(270000)).save(sys.argv[1],'PNG')",image]);
  const size=(await stat(image)).size;
  assert(size>170*1024 && size<300*1024);
  harness=await createHarness(process.argv[2]);
  for(let index=0;index<4;index++) {
    const id=randomUUID();
    const receipt=await harness.send({version:1,id,brand:'Synthetic',name:'Benchmark',model:String(index),actions:[{muscle:'back'}]},image);
    assert.equal(receipt.id,id);
  }
  console.log(JSON.stringify({syntheticImageBytes:size,workerdDispatchWallMs:harness.timings,hotWallMs:harness.timings.slice(1)}));
} finally {await harness?.close();await rm(dir,{recursive:true,force:true});}
