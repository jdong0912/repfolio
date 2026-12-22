// Run once on the intended trusted sender machine, never in a public CI job.
// Prints only the verifier. The raw credential is not transferred or printed during enrollment.
import {enrollWriter} from './writer-profile.mjs';
if(process.argv.length!==3) {
  console.error('Usage: node relay/enroll-writer.mjs exact-https-relay-origin');
  process.exitCode=1;
} else {
  try { console.log(await enrollWriter(process.argv[2])); }
  catch { console.error('Enrollment failed; check the origin and private directory, or rotate the existing profile explicitly.'); process.exitCode=1; }
}
