import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import lo from './locales/lo.json';
import en from './locales/en.json';

void i18n.use(initReactI18next).init({
  resources: {
    lo: { translation: lo },
    en: { translation: en }
  },
  lng: 'lo',
  fallbackLng: 'lo',
  interpolation: {
    escapeValue: false
  }
});

i18n.on('languageChanged', (lng) => {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lng;
  }
});

export default i18n;
