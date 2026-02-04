import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Tries to read from import.meta.env (Vite) or process.env (Expo/Standard)
// User requested VITE_SUPABASE_URL specifically.

const getEnvVar = (key: string) => {
  // 1. Try Expo public env var (Standard for Expo 49+)
  // NOTE: We must access these STATICALLY so the bundler can replace them.
  // Dynamic access like process.env[`EXPO_PUBLIC_${key}`] does NOT work in client bundles.
  if (key === 'SUPABASE_URL') {
    if (process.env.EXPO_PUBLIC_SUPABASE_URL) return process.env.EXPO_PUBLIC_SUPABASE_URL;
    if (process.env.VITE_SUPABASE_URL) return process.env.VITE_SUPABASE_URL;
  }
  if (key === 'SUPABASE_ANON_KEY') {
    if (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY) return process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    if (process.env.VITE_SUPABASE_ANON_KEY) return process.env.VITE_SUPABASE_ANON_KEY;
  }

  // Fallback for other keys or if direct access failed (though unlikely if env is set)
  const expoKey = `EXPO_PUBLIC_${key}`;
  if (process.env[expoKey]) return process.env[expoKey];
  
  // 2. Try VITE_ prefix (if using Vite)
  const viteKey = `VITE_${key}`;
  
  // Note: We removed import.meta check because it crashes Expo Web Metro bundler.
  // If you are using Vite, make sure to expose env vars via process.env or define plugin.
  
  // 3. Try direct process.env access (Node/Legacy)
  if (process.env[viteKey]) return process.env[viteKey];
  
  return '';
};

const supabaseUrl = getEnvVar('SUPABASE_URL');
const supabaseAnonKey = getEnvVar('SUPABASE_ANON_KEY');

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn('Supabase URL or Anon Key is missing. Check your environment variables.');
}

// Prevent crash if env vars are missing
const url = supabaseUrl || 'https://setup-project.supabase.co';
const key = supabaseAnonKey || 'setup-anon-key';

// Custom Storage Adapter to avoid AsyncStorage issues on Web
const customStorage = {
  getItem: (key: string) => {
    if (Platform.OS === 'web') {
      return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
    }
    return AsyncStorage.getItem(key);
  },
  setItem: (key: string, value: string) => {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined') window.localStorage.setItem(key, value);
      return Promise.resolve();
    }
    return AsyncStorage.setItem(key, value);
  },
  removeItem: (key: string) => {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined') window.localStorage.removeItem(key);
      return Promise.resolve();
    }
    return AsyncStorage.removeItem(key);
  },
};

export const supabase = createClient(url, key, {
  auth: {
    storage: customStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
