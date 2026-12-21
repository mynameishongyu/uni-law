import { defineBackground } from 'wxt/utils/define-background';
import { startWorker } from '../background/worker.js';

export default defineBackground(() => {
  startWorker(chrome);
});
