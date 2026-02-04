import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Platform, Dimensions, SafeAreaView, StatusBar, PermissionsAndroid, Linking, Animated, Easing, Switch } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { useTheme } from '../lib/themeContext';
import { Microphone } from '../lib/microphone';
import { detectPitchRobust, getPitchFromFrequencyA4, PitchResult } from '../lib/tuner';

const { width } = Dimensions.get('window');

const NOTES = ["Do", "Do#", "Re", "Re#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"];

// Configuration Constants
const IN_TUNE_CENTS = 5;
const GAUGE_MIN = -50;
const GAUGE_MAX = 50;
const ANIMATION_DURATION = 150; // ms

export default function TunerScreen({ onBack }: { onBack: () => void }) {
  const { theme, mode, toggleMode } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  
  const [listening, setListening] = useState(false);
  const [pitch, setPitch] = useState<PitchResult | null>(null);
  const [inputLevel, setInputLevel] = useState(0); // 0.0 to 1.0
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  
  // Settings State
  const [micGain, setMicGain] = useState(1.5);
  const [noiseThreshold, setNoiseThreshold] = useState(0.02);
  const [a4Ref, setA4Ref] = useState(440);
  const [smoothing, setSmoothing] = useState(3); // Higher = smoother
  const [demoMode, setDemoMode] = useState(false);

  // Animation Values
  const needleAnim = useRef(new Animated.Value(0)).current;
  const opacityAnim = useRef(new Animated.Value(1)).current;

  // Smoothing Refs
  const centsHistory = useRef<number[]>([]);
  const lastValidCents = useRef<number>(0);

  // Derived Values
  const isNoisy = inputLevel < noiseThreshold && listening && !demoMode;
  const isSilent = inputLevel < 0.005 && listening && !demoMode;

  // --- Animation Logic ---
  useEffect(() => {
    let targetCents = 0;
    
    if (demoMode) {
      // Demo animation
      const interval = setInterval(() => {
        const randomCents = Math.sin(Date.now() / 500) * 40 + (Math.random() * 10 - 5);
        Animated.timing(needleAnim, {
          toValue: randomCents,
          duration: 300,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }).start();
        setPitch({
            noteName: "La",
            octave: 4,
            frequency: 440 * Math.pow(2, randomCents / 1200),
            cents: Math.round(randomCents),
            deviation: 0
        });
      }, 300);
      return () => clearInterval(interval);
    }

    if (pitch) {
      // Clamp target
      targetCents = Math.max(GAUGE_MIN, Math.min(GAUGE_MAX, pitch.cents));
      lastValidCents.current = targetCents;
    } else {
        // Return to 0 or stay at last valid? 
        // If silent/noisy, maybe drift to 0 or stay. Let's drift to 0.
        targetCents = isSilent ? 0 : lastValidCents.current;
    }

    Animated.timing(needleAnim, {
      toValue: targetCents,
      duration: ANIMATION_DURATION,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();

  }, [pitch, isSilent, isNoisy, demoMode]);

  // Unmount Check
  const isMounted = useRef(true);
  useEffect(() => {
    isMounted.current = true;
    return () => { 
        isMounted.current = false;
        try { Microphone.stop(); } catch (e) { console.warn(e); }
    };
  }, []);

  // --- Audio Processing ---
  const handleBuffer = useCallback((buffer: Float32Array) => {
    if (!isMounted.current) return;

    // 1. Gain
    const scaled = new Float32Array(buffer.length);
    for (let i = 0; i < buffer.length; i++) scaled[i] = buffer[i] * micGain;
    
    // 2. Detect
    const result = detectPitchRobust(scaled, 44100);
    const rms = result.rms;
    setInputLevel(rms); // Visual feedback only

    if (rms < noiseThreshold) {
      // Too quiet/noisy
      // Don't clear pitch immediately to avoid flickering, but stop updating if too long
      return; 
    }

    if (result.pitch) {
        const p = getPitchFromFrequencyA4(result.pitch.frequency, a4Ref);
        if (p) {
            // Smoothing Logic
            centsHistory.current.push(p.cents);
            if (centsHistory.current.length > smoothing) centsHistory.current.shift();
            
            const avgCents = centsHistory.current.reduce((a, b) => a + b, 0) / centsHistory.current.length;
            
            setPitch({ ...p, cents: Math.round(avgCents) });
        }
    }
  }, [micGain, noiseThreshold, a4Ref, smoothing]);

  // --- Controls ---
  const toggleTuner = async () => {
    if (listening) {
      try { Microphone.stop(); } catch (e) {}
      setListening(false);
      setPitch(null);
      setInputLevel(0);
      centsHistory.current = [];
    } else {
      setPermissionError(null);
      if (Platform.OS === 'android') {
        const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
             setPermissionError("Permissão negada. Habilite nas configurações.");
             return;
        }
      }
      
      try {
        await Microphone.start(handleBuffer);
        setListening(true);
      } catch (err: any) {
        if (err.message?.includes("init") || err.message === "NATIVE_MODULE_MISSING") {
             setPermissionError("Erro: Microfone nativo não disponível no Expo Go. Use o modo DEMO para testar o layout.");
        } else {
             setPermissionError("Erro ao iniciar: " + err.message);
        }
      }
    }
  };



  // --- Render Helpers ---
  const interpolatedRotate = needleAnim.interpolate({
    inputRange: [-50, 50],
    outputRange: ['-60deg', '60deg'],
    extrapolate: 'clamp',
  });

  const interpolatedTranslateX = needleAnim.interpolate({
    inputRange: [-50, 50],
    outputRange: [-150, 150], // Ruler width / 2
    extrapolate: 'clamp',
  });

  const statusColor = useMemo(() => {
    if (isNoisy || isSilent) return theme.textSecondary;
    if (!pitch) return theme.textSecondary;
    const abs = Math.abs(pitch.cents);
    if (abs <= IN_TUNE_CENTS) return '#4CAF50'; // Green
    return '#E53935'; // Red
  }, [pitch, isNoisy, isSilent, theme]);

  const statusText = useMemo(() => {
    if (isSilent) return "SILÊNCIO";
    if (isNoisy) return "SINAL FRACO";
    if (!pitch) return "OUVINDO...";
    const abs = Math.abs(pitch.cents);
    if (abs <= IN_TUNE_CENTS) return "AFINADO";
    return pitch.cents < 0 ? "BAIXO (AUMENTAR)" : "ALTO (DIMINUIR)";
  }, [pitch, isNoisy, isSilent]);

  // --- Sub-components ---
  
  // 1. Semicircle Gauge
  const renderGauge = () => {
    const ticks = [];
    for (let i = -50; i <= 50; i += 10) {
      const angle = (i / 50) * 60;
      const isCenter = i === 0;
      ticks.push(
        <View key={i} style={[styles.gaugeTick, { 
            height: isCenter ? 20 : 12,
            backgroundColor: isCenter ? '#FFF' : theme.textSecondary,
            transform: [{ rotate: `${angle}deg` }, { translateY: -140 }] 
        }]}>
            {Math.abs(i) % 20 === 0 && <Text style={[styles.tickLabel, { transform: [{ rotate: `${-angle}deg` }] }]}>{i}</Text>}
        </View>
      );
    }

    return (
      <View style={styles.gaugeContainer}>
        {/* Arc Background - approximated with border */}
        <View style={styles.arcMask}>
            <View style={[styles.arcLine, { borderColor: theme.border }]} />
        </View>
        
        {/* Green Zone */}
        <View style={styles.zoneSector} /> 

        {/* Ticks */}
        <View style={styles.ticksContainer}>
            {ticks}
        </View>

        {/* Needle */}
        <Animated.View style={[styles.needleContainer, { transform: [{ rotate: interpolatedRotate }] }]}>
            <View style={[styles.needle, { backgroundColor: statusColor }]} />
        </Animated.View>
        
        <View style={[styles.pivot, { backgroundColor: theme.background }]} />
      </View>
    );
  };

  // 2. Linear Ruler
  const renderRuler = () => {
    return (
      <View style={styles.rulerContainer}>
        <View style={[styles.rulerLine, { backgroundColor: theme.border }]} />
        <View style={styles.rulerCenterMarker} />
        {/* Animated Marker */}
        <Animated.View style={[styles.rulerMarkerObj, { transform: [{ translateX: interpolatedTranslateX }] }]}>
            <View style={[styles.rulerKnob, { backgroundColor: statusColor }]} />
        </Animated.View>
        <View style={styles.rulerLabels}>
             <Text style={styles.rulerText}>-50</Text>
             <Text style={styles.rulerText}>0</Text>
             <Text style={styles.rulerText}>+50</Text>
        </View>
      </View>
    );
  };

  if (settingsOpen) {
    return <SettingsView 
        theme={theme} 
        onClose={() => setSettingsOpen(false)}
        config={{ micGain, noiseThreshold, a4Ref, smoothing, demoMode }}
        setConfig={{ setMicGain, setNoiseThreshold, setA4Ref, setSmoothing, setDemoMode }}
        toggleMode={toggleMode}
        currentMode={mode}
    />;
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={theme.background} />
      
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.iconBtn}>
          <Ionicons name="arrow-back" size={24} color={theme.text} />
        </TouchableOpacity>
        
        <Text style={styles.headerTitle}>A4 = {a4Ref}Hz</Text>

        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <TouchableOpacity onPress={toggleMode} style={[styles.iconBtn, { marginRight: 8 }]}>
                <Ionicons name={mode === 'dark' ? "moon" : "sunny"} size={24} color={theme.text} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setSettingsOpen(true)} style={styles.iconBtn}>
                <Ionicons name="settings-outline" size={24} color={theme.text} />
            </TouchableOpacity>
        </View>
      </View>

      <View style={styles.mainContent}>
        {/* Gauge Area */}
        <View style={styles.gaugeArea}>
            {renderGauge()}
        </View>

        {/* Ruler Area */}
        {renderRuler()}

        {/* Note Display */}
        <View style={styles.noteContainer}>
            <Text style={[styles.bigNote, { color: statusColor }]}>
                {pitch ? pitch.noteName : '--'}
                <Text style={styles.octave}>{pitch ? pitch.octave : ''}</Text>
            </Text>
            <View style={styles.statsRow}>
                <Text style={styles.statText}>
                    {pitch ? `${pitch.frequency.toFixed(1)} Hz` : '-- Hz'}
                </Text>
                <Text style={styles.statSeparator}>•</Text>
                <Text style={[styles.statText, { color: statusColor }]}>
                    {pitch ? (pitch.cents > 0 ? `+${pitch.cents}` : pitch.cents) : '--'} cents
                </Text>
            </View>
            <Text style={[styles.statusLabel, { color: statusColor }]}>
                {statusText}
            </Text>
        </View>

        {/* Error Message */}
        {permissionError && (
            <View style={styles.errorBox}>
                <Ionicons name="warning" size={20} color="#FFA000" />
                <Text style={styles.errorText}>{permissionError}</Text>
            </View>
        )}

        {/* Start Button */}
        {!demoMode && (
        <TouchableOpacity 
            onPress={toggleTuner}
            style={[styles.startBtn, { backgroundColor: listening ? '#E53935' : theme.primary }]}
        >
            <Ionicons name={listening ? "stop" : "mic"} size={24} color="#FFF" />
            <Text style={styles.startBtnText}>
                {listening ? "PARAR" : "INICIAR"}
            </Text>
        </TouchableOpacity>
        )}
        
        {demoMode && (
            <TouchableOpacity onPress={() => setDemoMode(false)} style={styles.demoBadge}>
                <Text style={styles.demoText}>MODO DEMO (Toque para sair)</Text>
            </TouchableOpacity>
        )}

      </View>
    </SafeAreaView>
  );
}

// Settings Component
const SettingsView = ({ theme, onClose, config, setConfig, toggleMode, currentMode }: any) => {
    const styles = useMemo(() => createStyles(theme), [theme]);
    
    const NumberControl = ({ label, value, setter, min, max, step, format }: any) => (
        <View style={styles.settingRow}>
            <Text style={styles.settingLabel}>{label}</Text>
            <View style={styles.ctrlGroup}>
                <TouchableOpacity onPress={() => setter((v: number) => Math.max(min, +(v - step).toFixed(3)))} style={styles.ctrlBtn}>
                    <Text style={styles.ctrlBtnText}>-</Text>
                </TouchableOpacity>
                <Text style={styles.settingValue}>{format ? format(value) : value}</Text>
                <TouchableOpacity onPress={() => setter((v: number) => Math.min(max, +(v + step).toFixed(3)))} style={styles.ctrlBtn}>
                    <Text style={styles.ctrlBtnText}>+</Text>
                </TouchableOpacity>
            </View>
        </View>
    );

    return (
        <SafeAreaView style={styles.container}>
            <View style={styles.header}>
                <Text style={styles.headerTitle}>Configurações</Text>
                <TouchableOpacity onPress={onClose} style={styles.iconBtn}>
                    <Ionicons name="close" size={24} color={theme.text} />
                </TouchableOpacity>
            </View>
            <View style={styles.settingsContent}>
                <NumberControl 
                    label="Ganho do Microfone" 
                    value={config.micGain} 
                    setter={setConfig.setMicGain} 
                    min={0.1} max={5.0} step={0.1} 
                    format={(v: number) => `${v.toFixed(1)}x`}
                />
                <NumberControl 
                    label="Referência A4" 
                    value={config.a4Ref} 
                    setter={config.setA4Ref} 
                    min={430} max={450} step={1} 
                    format={(v: number) => `${v} Hz`}
                />
                <NumberControl 
                    label="Suavização (Frames)" 
                    value={config.smoothing} 
                    setter={config.setSmoothing} 
                    min={0} max={10} step={1} 
                />
                 <NumberControl 
                    label="Sensibilidade (Ruído)" 
                    value={config.noiseThreshold} 
                    setter={config.setNoiseThreshold} 
                    min={0.001} max={0.1} step={0.005} 
                />
                
                <View style={styles.settingRow}>
                    <Text style={styles.settingLabel}>Modo Demonstração</Text>
                    <TouchableOpacity 
                        style={[styles.toggleBtn, { backgroundColor: config.demoMode ? theme.success : theme.surface }]}
                        onPress={() => config.setDemoMode(!config.demoMode)}
                    >
                        <Text style={{ color: config.demoMode ? '#FFF' : theme.text }}>{config.demoMode ? "ATIVADO" : "DESATIVADO"}</Text>
                    </TouchableOpacity>
                </View>
            </View>
        </SafeAreaView>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#121214', // Dark background as requested
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  headerTitle: {
    color: '#E1E1E6',
    fontSize: 16,
    fontWeight: '600',
  },
  iconBtn: {
    padding: 12,
    backgroundColor: theme.surfaceVariant || '#333', // Use theme or fallback
    borderRadius: 24, // Circle
    marginHorizontal: 4,
    ...Platform.select({
        ios: {
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 2 },
            shadowOpacity: 0.25,
            shadowRadius: 3.84,
        },
        android: {
            elevation: 4,
        },
    }),
  },
  mainContent: {
    flex: 1,
    alignItems: 'center',
    paddingTop: 40,
  },
  // Gauge
  gaugeArea: {
    width: 300,
    height: 150, // Half circle
    alignItems: 'center',
    justifyContent: 'flex-start', // Show top half of the circle
    overflow: 'hidden',
    marginBottom: 20,
  },
  gaugeContainer: {
    width: 300,
    height: 300,
    borderRadius: 150,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arcMask: {
    position: 'absolute',
    width: 280,
    height: 280,
    borderRadius: 140,
    borderWidth: 2,
    borderColor: '#333',
  },
  arcLine: {
    width: '100%',
    height: '100%',
    borderRadius: 140,
    borderWidth: 2,
    opacity: 0.3,
  },
  zoneSector: {
    position: 'absolute',
    top: 0,
    width: 20, // Approx width for +/- 5 cents at top
    height: 150,
    backgroundColor: 'rgba(76, 175, 80, 0.2)',
    // Complex rotation logic simplified for UI
  },
  ticksContainer: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gaugeTick: {
    position: 'absolute',
    width: 2,
    backgroundColor: '#666',
    top: '50%',
    left: '50%',
    marginLeft: -1,
    marginTop: -1, // Center pivot
  },
  tickLabel: {
    color: '#888',
    fontSize: 10,
    marginTop: -20,
    textAlign: 'center',
    width: 40,
    marginLeft: -20,
  },
  needleContainer: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  needle: {
    width: 4,
    height: 140,
    borderRadius: 2,
    position: 'absolute',
    top: 10, // Offset from edge
  },
  pivot: {
    position: 'absolute',
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#121214',
    borderWidth: 2,
    borderColor: '#666',
  },
  // Ruler
  rulerContainer: {
    width: 320,
    height: 60,
    marginTop: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rulerLine: {
    width: 300,
    height: 2,
    backgroundColor: '#444',
  },
  rulerCenterMarker: {
    position: 'absolute',
    width: 2,
    height: 10,
    backgroundColor: '#444',
    top: 25,
  },
  rulerMarkerObj: {
    position: 'absolute',
    top: 15,
  },
  rulerKnob: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginLeft: -6,
  },
  rulerLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: 320,
    paddingHorizontal: 10,
    marginTop: 8,
  },
  rulerText: {
    color: '#666',
    fontSize: 12,
  },
  // Note Info
  noteContainer: {
    alignItems: 'center',
    marginTop: 30,
    marginBottom: 40,
  },
  bigNote: {
    fontSize: 72,
    fontWeight: 'bold',
    color: '#E1E1E6',
    includeFontPadding: false,
  },
  octave: {
    fontSize: 32,
    color: '#888',
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  statText: {
    color: '#888',
    fontSize: 18,
    fontVariant: ['tabular-nums'],
  },
  statSeparator: {
    color: '#444',
    marginHorizontal: 10,
  },
  statusLabel: {
    marginTop: 12,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  // Controls
  startBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#8257E5',
    paddingVertical: 16,
    paddingHorizontal: 32,
    borderRadius: 32,
    gap: 12,
  },
  startBtnText: {
    color: '#FFF',
    fontSize: 18,
    fontWeight: '600',
  },
  demoBadge: {
    padding: 8,
    backgroundColor: '#2D2D30',
    borderRadius: 8,
    marginTop: 10,
  },
  demoText: {
    color: '#4CAF50',
    fontSize: 12,
    fontWeight: 'bold',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 160, 0, 0.1)',
    padding: 12,
    borderRadius: 8,
    marginHorizontal: 20,
    marginBottom: 20,
    gap: 10,
  },
  errorText: {
    color: '#FFA000',
    fontSize: 14,
    flex: 1,
  },
  // Settings
  settingsContent: {
    padding: 20,
    gap: 24,
  },
  settingRow: {
    marginBottom: 16,
  },
  settingLabel: {
    color: '#888',
    marginBottom: 8,
    fontSize: 14,
  },
  ctrlGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#202024',
    borderRadius: 8,
    padding: 4,
  },
  ctrlBtn: {
    padding: 12,
    backgroundColor: '#2D2D30',
    borderRadius: 6,
    width: 48,
    alignItems: 'center',
  },
  ctrlBtnText: {
    color: '#FFF',
    fontSize: 18,
    fontWeight: 'bold',
  },
  settingValue: {
    color: '#E1E1E6',
    fontSize: 16,
    fontWeight: '600',
  },
  toggleBtn: {
    padding: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
});
