import { defineContentScript } from 'wxt/utils/define-content-script';
import { startContent } from '@/content/controller';
import { createPanel } from '@/panel/mount';
import { MATCH } from '@/platform';

export default defineContentScript({
  matches: [MATCH],
  world: 'ISOLATED',
  runAt: 'document_idle',
  main(ctx) {
    startContent(ctx, createPanel);
  },
});
