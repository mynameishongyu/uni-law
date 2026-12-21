import { defineContentScript } from 'wxt/utils/define-content-script';
import { MATCH } from '@/platform';
import { startContent } from '@/content/controller';
import { createPanel } from '@/panel/mount';

export default defineContentScript({
  matches: [MATCH],
  world: 'ISOLATED',
  runAt: 'document_idle',
  main(ctx) {
    startContent(ctx, createPanel);
  },
});
