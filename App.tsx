import React, { useState, useEffect } from 'react';
import { View, Text, ActivityIndicator } from 'react-native';
import MainScreen from './src/screens/MainScreen';
import TunerScreen from './src/screens/TunerScreen';
import { ThemeProvider } from './src/lib/themeContext';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { AuthProvider } from './src/context/AuthContext';
import AuthGate from './src/components/AuthGate';

console.log('App Module Evaluating...');

export default function App() {
  const [currentScreen, setCurrentScreen] = useState<'Main' | 'Tuner'>('Main');
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    console.log('App: Mounted, waiting for native modules...');
    // Give native modules a moment to initialize
    const timer = setTimeout(() => {
      console.log('App: Setting isReady to true');
      setIsReady(true);
    }, 100);
    return () => clearTimeout(timer);
  }, []);

  if (!isReady) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#ffffff' }}>
        <ActivityIndicator size="large" color="#0000ff" />
        <Text style={{ marginTop: 20, color: '#000' }}>Iniciando App...</Text>
      </View>
    );
  }

  return (
    <ErrorBoundary>
      <AuthProvider>
        <ThemeProvider>
          <AuthGate>
            {currentScreen === 'Main' ? (
              <MainScreen onNavigateToTuner={() => setCurrentScreen('Tuner')} />
            ) : (
              <TunerScreen onBack={() => setCurrentScreen('Main')} />
            )}
          </AuthGate>
        </ThemeProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
