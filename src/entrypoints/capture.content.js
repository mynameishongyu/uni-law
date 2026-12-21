import { defineContentScript } from 'wxt/utils/define-content-script';
import { MATCH } from '../shared/platform.js';
import { installCapture } from '../page/capture.js';

export default defineContentScript({
  matches: [MATCH],
  world: 'MAIN',
  runAt: 'document_start',
  main: installCapture,
});
