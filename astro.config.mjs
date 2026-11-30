import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

export default defineConfig({
  site: 'https://movakate.com',
  adapter: cloudflare(),
  // Locales are plain folders: /ru and /en. Root (/) redirects by language/country.
});
