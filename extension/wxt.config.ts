import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Maiseat Desk',
    description: 'Giữ vé Maiseat bằng API ngay trên trang. Không license, không tự thanh toán.',
    minimum_chrome_version: '116',
    permissions: ['storage', 'offscreen', 'tabs', 'alarms', 'webRequest', 'declarativeNetRequestWithHostAccess'],
    host_permissions: [
      'https://www.maiseat.com/*',
      'https://maiseat.com/*',
      'https://rest.maiseat.com/*',
    ],
    action: { default_title: 'Maiseat Desk' },
  },
  vite: () => ({ plugins: [tailwindcss()] }),
});
