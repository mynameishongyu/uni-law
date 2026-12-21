import { defineContentScript } from 'wxt/utils/define-content-script';
import { MATCH } from '../../utils/platform.ts';
import { startContent } from './controller.js';
import { createPanel } from './mount.jsx';

export default defineContentScript({
  matches: [MATCH],
  world: 'ISOLATED',
  runAt: 'document_idle',
  main(ctx) {
    startContent(ctx, createPanel);
  },
});
