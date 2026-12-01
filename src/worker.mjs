import { solve, findRepair } from './core/model.mjs';
import { auditRun } from './mechanics/two-link.mjs';
import { createDispatcher } from './dispatch.mjs';

const dispatch = createDispatcher({ solve, findRepair, auditRun });
self.addEventListener('message', event => {
  self.postMessage(dispatch(event.data));
});
