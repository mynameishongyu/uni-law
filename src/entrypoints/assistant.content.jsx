import { defineContentScript } from 'wxt/utils/define-content-script';
import { MATCH } from '../shared/platform.js';
import { startContent } from '../content/main.js';
import { createPanel } from '../content/panel/mount.jsx';

export default defineContentScript({
  matches: [MATCH],
  world: 'ISOLATED',
  runAt: 'document_idle',
  main(ctx) {
    startContent(ctx, createPanel);
  },
});
