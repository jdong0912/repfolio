// Workerd's entrypoint must export handlers only, not the core test constants.
import worker from './worker-core.js';
export default worker;
