// Ayarlar: ortam değişkenleriyle geçersiz kılınabilir.
export const SITE = (process.env.SITE_URL || 'https://mirayincibasaran.com').replace(/\/$/, '');
export const START_PATHS = ['/', '/en/'];          // TR ve EN giriş noktaları
export const MAX_PAGES = Number(process.env.MAX_PAGES || 60);
export const OUT = 'audit-output';

// Lighthouse ile ölçülecek önemli sayfalar (TR + EN)
export const LIGHTHOUSE_PATHS = ['/', '/projeler/', '/yazilar/', '/en/'];

export const VIEWPORTS = {
  mobile: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  desktop: { width: 1440, height: 900 }
};
