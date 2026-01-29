import React, { useState } from 'react';
import MainScreen from './src/screens/MainScreen';
import TunerScreen from './src/screens/TunerScreen';
import { ThemeProvider } from './src/lib/themeContext';

export default function App() {
  const [currentScreen, setCurrentScreen] = useState<'Main' | 'Tuner'>('Main');

  return (
    <ThemeProvider>
      {currentScreen === 'Main' ? (
        <MainScreen onNavigateToTuner={() => setCurrentScreen('Tuner')} />
      ) : (
        <TunerScreen onBack={() => setCurrentScreen('Main')} />
      )}
    </ThemeProvider>
  );
}
