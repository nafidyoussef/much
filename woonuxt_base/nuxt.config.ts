import { createResolver } from '@nuxt/kit';
import { defineNuxtConfig } from 'nuxt/config';
import tailwindcss from '@tailwindcss/vite';

const { resolve } = createResolver(import.meta.url);
const GQL_HOST = process.env.GQL_HOST || 'https://api.much.ma/graphql';
const APP_HOST = process.env.APP_HOST || 'https://much.ma';

export default defineNuxtConfig({
  compatibilityDate: '2026-07-10',
  ssr: true,
  devtools: { enabled: false },

  image: {
    provider: 'vercel',
    domains: ['api.much.ma'],
    format: ['webp'],
    quality: 75,
    screens: { xs: 320, sm: 480, md: 640, lg: 1024, xl: 1280, xxl: 1536 },
  },
  nitro: {
    vercel: {
      config: {
        images: { minimumCacheTTL: 2592000 }, // 30 jours
      },
    },
  },
  experimental: {
    payloadExtraction: false,
    appManifest: false,
    asyncContext: true,
  },
  vite: {
    plugins: [tailwindcss()],
    build: {
      target: 'es2020',
      cssCodeSplit: true,
      sourcemap: false,
    },
  },
  app: {
    head: {
      htmlAttrs: { lang: 'fr' },
      link: [
        { rel: 'icon', href: '/logo.png', type: 'image/png' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png', sizes: '180x180' },
        { rel: 'preconnect', href: 'https://api.much.ma', crossorigin: 'anonymous' },
      ],
    },
  },
  // Conserver les plugins pour ne pas casser le checkout ou la session.
  plugins: [
    resolve('./app/plugins/gql-auth.ts'),
    resolve('./app/plugins/init.ts'),
    resolve('./app/plugins/payment-gateways/stripe.ts'),
    resolve('./app/plugins/payment-gateways/paypal.ts'),
    resolve('./app/plugins/payment-gateways/cod.ts'),
    resolve('./app/plugins/payment-gateways/cheque.ts'),
    resolve('./app/plugins/restore-woo-session.client.ts'),
  ],
  components: [{ path: resolve('./app/components'), pathPrefix: false }],
  modules: [
    resolve('./modules/woonuxt-bridge.ts'),
    '@nuxt/icon',
    '@nuxt/image',
    '@nuxtjs/i18n',
    '@nuxt/eslint',
    '@vite-pwa/nuxt',
    '@nuxtjs/sitemap',
  ],
  css: [resolve('./app/assets/css/main.css')],
  runtimeConfig: {
    announcementText: process.env.PUBLIC_ANNOUNCEMENT_TEXT || 'Livraison rapide partout au Maroc',
    public: {
      'graphql-client': {
        clients: {
          default: {
            host: GQL_HOST,
            headers: { Origin: APP_HOST },
            fetchOptions: { mode: 'cors', credentials: 'include' },
          },
        },
      },
    },
  },
  alias: {
    '#constants': resolve('./app/constants'),
    '#types': resolve('./app/types'),
    '#gql': resolve('./app/gql'),
    '#gql/default': resolve('./app/gql/default.ts'),
  },
  hooks: {
    'pages:extend'(pages) {
      const addPage = (name: string, path: string, file: string) => {
        pages.push({ name, path, file: resolve(`./app/pages/${file}`) });
      };
      addPage('product-page-pager', '/products/page/:pageNumber', 'products.vue');
      addPage('product-category-page', '/product-category/:categorySlug', 'product-category/[slug].vue');
      addPage('product-category-page-pager', '/product-category/:categorySlug/page/:pageNumber', 'product-category/[slug].vue');
      addPage('order-received', '/checkout/order-received/:orderId', 'order-summary.vue');
      addPage('order-summary', '/order-summary/:orderId', 'order-summary.vue');
    },
  },
  // Test sans PWA : conserver le module pour la compatibilité des imports.
  // Les anciens service workers doivent être désinstallés séparément.
  pwa: {
    disable: true,
    manifest: {
      name: 'Much.ma', short_name: 'Much', start_url: '/',
      display: 'standalone', background_color: '#ffffff', theme_color: '#ff4f24',
    },
  },
  // Activer uniquement après vérification que le SSR public est anonyme,
  // sans panier, cookies de session, données personnelles ni Set-Cookie.
  // Variable Vercel : PUBLIC_CATALOG_ISR=true
  routeRules: {
    ...(process.env.PUBLIC_CATALOG_ISR === 'true' ? {
      '/': { isr: 1800 },
      '/products': { isr: 1800 },
      '/products/**': { isr: 1800 },
      '/product-category/**': { isr: 1800 },
      '/product/**': { isr: 3600 },
    } : {}),
    '/cart': { cache: false, headers: { 'Cache-Control': 'private, no-store' } },
    '/checkout': { cache: false, headers: { 'Cache-Control': 'private, no-store' } },
    '/checkout/**': { cache: false, headers: { 'Cache-Control': 'private, no-store' } },
    '/my-account': { cache: false, headers: { 'Cache-Control': 'private, no-store' } },
    '/my-account/**': { cache: false, headers: { 'Cache-Control': 'private, no-store' } },
    '/order-summary/**': { cache: false, headers: { 'Cache-Control': 'private, no-store' } },
    '/wishlist': { cache: false, headers: { 'Cache-Control': 'private, no-store' } },
  },
  i18n: {
    locales: [{ code: 'fr_FR', file: 'fr-FR.json', name: 'Français 🇫🇷' }],
    langDir: 'locales', defaultLocale: 'fr_FR', strategy: 'no_prefix',
  }
});
