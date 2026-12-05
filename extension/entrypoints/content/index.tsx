import ReactDOM from 'react-dom/client';
import { createShadowRootUi } from 'wxt/utils/content-script-ui/shadow-root';
import App from './App';
import './style.css';

export default defineContentScript({
  matches: ['https://www.maiseat.com/*', 'https://maiseat.com/*'],
  runAt: 'document_end', cssInjectionMode: 'ui',
  async main(ctx) {
    if (window.top !== window) return;
    const match = /\/(?:shows|skuSelect)\/([1-9]\d{0,14})(?:\/|$)/.exec(location.pathname);
    const initialInput = match?.[1] ?? '';
    const ui = await createShadowRootUi(ctx, {
      name: 'maiseat-desk', position: 'overlay', anchor: 'body', isolateEvents: true,
      onMount(container) { const app = document.createElement('div'); container.append(app); const root = ReactDOM.createRoot(app); root.render(<App initialInput={initialInput}/>); return root; },
      onRemove(root) { root?.unmount(); },
    });
    ui.mount();
  },
});
