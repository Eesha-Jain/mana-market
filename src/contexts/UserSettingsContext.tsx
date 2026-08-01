'use client';

import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { applyTextCase } from '../utils/settings';
import {
  DEFAULT_USER_SETTINGS,
  isSettingConfigured,
  loadUserSettings,
  resolveDescriptionCase,
  resolveTitleCase,
  type PhotoCaptureTarget,
  type UserSettingKey,
  type UserSettings,
} from '../utils/settings';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import { fetchUserSettingsAction, saveUserSettingsAction } from '@/lib/settings/actions';
import { getAccessToken } from '@/lib/supabase/client';
import { formatSchemaOrDbError } from '@/utils/schemaError';

export type SettingsSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

interface UserSettingsContextType {
  settings: UserSettings;
  updateSettings: (patch: Partial<UserSettings>) => void;
  isSettingConfigured: (key: UserSettingKey) => boolean;
  applyDefaultTitleCase: (text: string) => string;
  applyDefaultDescriptionCase: (text: string) => string;
  photoCaptureTarget: PhotoCaptureTarget | null;
  saveStatus: SettingsSaveStatus;
}

const UserSettingsContext = createContext<UserSettingsContextType | null>(null);

export function UserSettingsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const toast = useToast();
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_USER_SETTINGS);
  const [saveStatus, setSaveStatus] = useState<SettingsSaveStatus>('idle');

  const pendingSaveRef = useRef<UserSettings | null>(null);
  const isSavingRef = useRef(false);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveGenerationRef = useRef(0);

  useEffect(() => {
    if (!user) {
      setSettings(DEFAULT_USER_SETTINGS);
      setSaveStatus('idle');
      pendingSaveRef.current = null;
      return;
    }

    let active = true;
    void (async () => {
      try {
        const token = await getAccessToken();
        if (!token || !active) return;
        const remote = await fetchUserSettingsAction(token);
        if (active) setSettings(loadUserSettings(remote));
      } catch (err) {
        if (active) {
          toast.error(formatSchemaOrDbError(err, 'Failed to load settings.'));
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [user, toast]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    };
  }, []);

  const flushSaves = useCallback(async () => {
    if (isSavingRef.current) return;
    isSavingRef.current = true;
    setSaveStatus('saving');

    try {
      while (pendingSaveRef.current) {
        const snapshot = pendingSaveRef.current;
        pendingSaveRef.current = null;
        const generation = saveGenerationRef.current;

        try {
          const token = await getAccessToken();
          if (!token) {
            toast.error('Sign in required to save settings.');
            setSaveStatus('error');
            return;
          }
          await saveUserSettingsAction(token, snapshot);
        } catch (err) {
          toast.error(formatSchemaOrDbError(err, 'Failed to save settings.'));
          setSaveStatus('error');
          return;
        }

        // Newer patch arrived while awaiting — persist the latest next.
        if (pendingSaveRef.current || generation !== saveGenerationRef.current) {
          continue;
        }

        setSaveStatus('saved');
        if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
        savedTimerRef.current = setTimeout(() => {
          setSaveStatus(current => (current === 'saved' ? 'idle' : current));
        }, 2000);
      }
    } finally {
      isSavingRef.current = false;
      if (pendingSaveRef.current) void flushSaves();
    }
  }, [toast]);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setSettings(prev => {
      const next = loadUserSettings({ ...prev, ...patch });
      pendingSaveRef.current = next;
      saveGenerationRef.current += 1;
      void flushSaves();
      return next;
    });
  }, [flushSaves]);

  const checkConfigured = (key: UserSettingKey) => isSettingConfigured(settings, key);

  const applyDefaultTitleCase = (text: string) => applyTextCase(text, resolveTitleCase(settings));

  const applyDefaultDescriptionCase = (text: string) =>
    applyTextCase(text, resolveDescriptionCase(settings));

  return (
    <UserSettingsContext.Provider
      value={{
        settings,
        updateSettings,
        isSettingConfigured: checkConfigured,
        applyDefaultTitleCase,
        applyDefaultDescriptionCase,
        photoCaptureTarget: settings.photoCaptureTarget,
        saveStatus,
      }}
    >
      {children}
    </UserSettingsContext.Provider>
  );
}

export function useUserSettings() {
  const ctx = useContext(UserSettingsContext);
  if (!ctx) throw new Error('useUserSettings must be inside <UserSettingsProvider>');
  return ctx;
}
