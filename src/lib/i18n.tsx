import React, { createContext, useContext, useEffect, useState } from 'react';
import { getSetting, setSetting, type LanguageCode } from '../store/db';

type TranslationDictionary = Record<string, string>;

const dictionaries: Record<LanguageCode, TranslationDictionary> = {
  en: {
    appName: 'KaziDesk.com',
    dashboard: 'Dashboard',
    searchPlaceholder: 'Search tools, notes, to-dos, reminders...',
    noResults: 'No matching tools or records found.',
    offlineBanner: 'Offline Mode — Running 100% locally in your browser.',
    installApp: 'Install App',
    installOnIos: 'Install on iOS',
    themeLight: 'Light mode',
    themeDark: 'Dark mode',
    catFileTools: 'File Tools',
    catCapture: 'Capture',
    catTimePlanning: 'Time & Planning',
    catPersonalRecords: 'Personal Records',
    catPrecisionTools: 'Precision Tools',
    catSettings: 'Settings',
    comingSoonBadge: 'Scheduled Next',
    comingSoonTitle: 'Tool ready in next build pass',
    comingSoonBody:
      'This workspace slot is wired into your offline toolkit and will be unlocked in the next module pass. All data remains 100% client-side in IndexedDB.',
    desktopNote: 'Full support in desktop version',
    dropZoneTitle: 'Drop files here or click to browse',
    dropZoneSubtitle: 'Processed 100% locally on your device. Never uploaded.',
    processFiles: 'Process',
    downloadResult: 'Download',
    resetTool: 'Start Over',
    dashboardGreeting: 'Online productivity workspace',
    todaysReminders: "Today's Reminders",
    upcomingDeadlines: 'Upcoming Deadlines & To-Dos',
    recentFiles: 'Recent Files',
    quickAccess: 'Quick Access Tools',
    focusShortcut: 'Focus Timer',
    startFocus: 'Start 25m Focus',
    openTimer: 'Open Focus Timer',
    settingsTitle: 'Settings & Local Storage',
    appearance: 'Appearance',
    language: 'Language',
    currency: 'Default Currency',
    backupTitle: 'Encrypted Data Backup',
    exportBackup: 'Export Encrypted Backup',
    importBackup: 'Restore From Backup',
    storageUsage: 'Local Storage Usage',
    clearData: 'Clear All Local Data',
  },
  fr: {
    appName: 'KaziDesk.com',
    dashboard: 'Tableau de bord',
    searchPlaceholder: 'Rechercher outils, notes, tâches, rappels...',
    noResults: 'Aucun outil ou élément trouvé.',
    offlineBanner: 'Mode hors ligne — Exécution 100% locale dans votre navigateur.',
    installApp: 'Installer',
    installOnIos: 'Installer sur iOS',
    themeLight: 'Mode clair',
    themeDark: 'Mode sombre',
    catFileTools: 'Outils Fichiers',
    catCapture: 'Capture',
    catTimePlanning: 'Temps & Planification',
    catPersonalRecords: 'Dossiers Personnels',
    catPrecisionTools: 'Outils de Précision',
    catSettings: 'Paramètres',
    comingSoonBadge: 'Prochaine étape',
    comingSoonTitle: 'Outil prévu au prochain module',
    comingSoonBody:
      'Cet espace est déjà connecté à votre boîte à outils hors ligne et sera activé lors de la prochaine étape. Toutes vos données restent 100% locales.',
    desktopNote: 'Prise en charge complète sur ordinateur',
    dropZoneTitle: 'Déposez vos fichiers ici ou cliquez pour parcourir',
    dropZoneSubtitle: 'Traitement 100% local sur votre appareil. Aucun envoi en ligne.',
    processFiles: 'Traiter',
    downloadResult: 'Télécharger',
    resetTool: 'Réinitialiser',
    dashboardGreeting: 'Espace de travail productif en ligne',
    todaysReminders: "Rappels d'aujourd'hui",
    upcomingDeadlines: 'Échéances & Tâches à venir',
    recentFiles: 'Fichiers récents',
    quickAccess: 'Accès rapide',
    focusShortcut: 'Minuteur Focus',
    startFocus: 'Démarrer 25m Focus',
    openTimer: 'Ouvrir le minuteur',
    settingsTitle: 'Paramètres & Stockage Local',
    appearance: 'Apparence',
    language: 'Langue',
    currency: 'Devise par défaut',
    backupTitle: 'Sauvegarde Chiffrée',
    exportBackup: 'Exporter une sauvegarde chiffrée',
    importBackup: 'Restaurer une sauvegarde',
    storageUsage: 'Utilisation du stockage local',
    clearData: 'Effacer toutes les données',
  },
};

interface I18nContextValue {
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => Promise<void>;
  t: (key: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  language: 'en',
  setLanguage: async () => {},
  t: (key) => dictionaries.en[key] ?? key,
});

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLangState] = useState<LanguageCode>('en');

  useEffect(() => {
    getSetting<LanguageCode>('language', 'en').then((saved) => {
      if (saved === 'en' || saved === 'fr') {
        setLangState(saved);
      }
    });
  }, []);

  const setLanguage = async (lang: LanguageCode) => {
    setLangState(lang);
    await setSetting('language', lang);
  };

  const t = (key: string): string => {
    return dictionaries[language]?.[key] ?? dictionaries.en[key] ?? key;
  };

  return (
    <I18nContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </I18nContext.Provider>
  );
};

export function useI18n() {
  return useContext(I18nContext);
}
