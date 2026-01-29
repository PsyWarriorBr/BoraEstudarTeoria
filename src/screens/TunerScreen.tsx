
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Platform, Dimensions, SafeAreaView, StatusBar, PermissionsAndroid, Linking } from 'react-native';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { useTheme } from '../lib/themeContext';
import { Microphone } from '../lib/microphone';
import { detectPitchRobust, getPitchFromFrequency, PitchResult } from '../lib/tuner';

const { width } = Dimensions.get('window');
const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

const NOTES = ["Do", "Do#", "Re", "Re#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"];
const A4 = 440;

const TUNER_HTML = `
<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body>
<script>
const NOTES = ["Do", "Do#", "Re", "Re#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"];
const A4 = 440;

function getPitchFromFrequency(frequency) {
  if (frequency <= 0) return null;
  const midiNumFloat = 69 + 12 * Math.log2(frequency / A4);
  const midiNum = Math.round(midiNumFloat);
  const noteIndex = midiNum % 12;
  const noteName = NOTES[noteIndex];
  const octave = Math.floor(midiNum / 12) - 1;
  const targetFrequency = A4 * Math.pow(2, (midiNum - 69) / 12);
  const cents = 1200 * Math.log2(frequency / targetFrequency);
  return { noteName, octave, frequency, cents: Math.round(cents), deviation: frequency - targetFrequency };
}

function calculateRMS(buffer) {
    let sum = 0;
    for (let i = 0; i < buffer.length; i++) {
        sum += buffer[i] * buffer[i];
    }
    return Math.sqrt(sum / buffer.length);
}

function detectPitchRobust(buffer, sampleRate) {
    const SIZE = buffer.length;
    const MAX_SAMPLES = Math.floor(SIZE / 2);
    const MIN_FREQUENCY = 60;
    const MAX_FREQUENCY = 1200;
    const rms = calculateRMS(buffer);
    if (rms < 0.02) return { pitch: null, rms };

    const correlations = new Float32Array(MAX_SAMPLES);
    const minLag = Math.floor(sampleRate / MAX_FREQUENCY);
    const maxLag = Math.min(Math.floor(sampleRate / MIN_FREQUENCY), MAX_SAMPLES - 1);
    
    for (let lag = 0; lag < MAX_SAMPLES; lag++) {
        let sum = 0;
        for (let i = 0; i < MAX_SAMPLES; i++) {
            sum += buffer[i] * buffer[i + lag];
        }
        correlations[lag] = sum;
    }

    let d = 0;
    while (correlations[d] > correlations[d+1]) d++;
    const start = Math.max(d, minLag);
    let maxVal = -1;
    let maxPos = -1;
    
    for (let i = start; i <= maxLag; i++) {
        if (correlations[i] > correlations[i-1] && correlations[i] > correlations[i+1]) {
            if (correlations[i] > maxVal) {
                maxVal = correlations[i];
                maxPos = i;
            }
        }
    }
    
    if (maxPos !== -1) {
        const y1 = correlations[maxPos - 1];
        const y2 = correlations[maxPos];
        const y3 = correlations[maxPos + 1];
        const offset = (y1 - y3) / (2 * (y1 - 2 * y2 + y3));
        const truePeriod = maxPos + offset;
        const freq = sampleRate / truePeriod;
        if (freq >= MIN_FREQUENCY && freq <= MAX_FREQUENCY) {
            return { pitch: getPitchFromFrequency(freq), rms };
        }
    }
    return { pitch: null, rms };
}

let audioCtx;
let scriptNode;
let stream;
let isRunning = false;

window.startTuner = async function() {
    if (isRunning) return;
    try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const source = audioCtx.createMediaStreamSource(stream);
        scriptNode = audioCtx.createScriptProcessor(4096, 1, 1);
        scriptNode.onaudioprocess = function(e) {
            if (!isRunning) return;
            const buffer = e.inputBuffer.getChannelData(0);
            const result = detectPitchRobust(buffer, audioCtx.sampleRate);
            window.ReactNativeWebView.postMessage(JSON.stringify(result));
        };
        source.connect(scriptNode);
        scriptNode.connect(audioCtx.destination);
        isRunning = true;
    } catch (e) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ error: e.message }));
    }
};

window.stopTuner = function() {
    isRunning = false;
    if (scriptNode) scriptNode.disconnect();
    if (audioCtx) audioCtx.close();
    if (stream) stream.getTracks().forEach(track => track.stop());
};
</script>
</body>
</html>
`;

interface Props {
  onBack: () => void;
}

export default function TunerScreen({ onBack }: Props) {
  const { theme, mode } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  
  const webViewRef = useRef<WebView>(null);
  const [listening, setListening] = useState(false);
  const [pitch, setPitch] = useState<PitchResult | null>(null);
  const [inputLevel, setInputLevel] = useState(0); // 0.0 to 1.0 (RMS)
  const [permissionStatus, setPermissionStatus] = useState<'granted' | 'denied' | 'unknown'>('unknown');
  const [permissionError, setPermissionError] = useState<string | null>(null);

  const centsHistory = useRef<number[]>([]);
  const stablePitchRef = useRef<PitchResult | null>(null);
  const candidateRef = useRef<{ pitch: PitchResult; frames: number } | null>(null);
  const MAX_HISTORY = 5;
  const STABLE_FRAMES = 3;

  const isExpoGo = useMemo(() => {
    const ownership = (Constants as any).appOwnership;
    const execEnv = (Constants as any).executionEnvironment;
    return ownership === 'expo' || execEnv === ExecutionEnvironment.StoreClient;
  }, []);

  // Permission Check (Android)
  const checkAndRequestPermission = async () => {
    if (Platform.OS === 'android') {
        try {
            const check = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
            if (check) {
                setPermissionStatus('granted');
                return true;
            }

            const granted = await PermissionsAndroid.request(
                PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
                {
                    title: "Permissão de Microfone",
                    message: "O afinador precisa ouvir o som do instrumento para funcionar.",
                    buttonNeutral: "Perguntar depois",
                    buttonNegative: "Cancelar",
                    buttonPositive: "Permitir"
                }
            );

            if (granted === PermissionsAndroid.RESULTS.GRANTED) {
                setPermissionStatus('granted');
                return true;
            } else {
                setPermissionStatus('denied');
                return false;
            }
        } catch (err) {
            console.warn(err);
            return false;
        }
    }
    // Web/iOS handled differently or implicitly
    return true; 
  };

  const openSettings = () => {
      Linking.openSettings();
  };

  const processAudioData = (detectedPitch: PitchResult | null, rms: number) => {
    const visualLevel = Math.min(1, rms * 5);
    setInputLevel(visualLevel);

    const sameNote = (a: PitchResult | null, b: PitchResult | null) =>
      !!a && !!b && a.noteName === b.noteName && a.octave === b.octave;

    if (!detectedPitch) {
      centsHistory.current = [];
      candidateRef.current = null;
      return;
    }

    const stable = stablePitchRef.current;

    if (sameNote(stable, detectedPitch)) {
      centsHistory.current.push(detectedPitch.cents);
      if (centsHistory.current.length > MAX_HISTORY) {
        centsHistory.current.shift();
      }
      const avgCents = centsHistory.current.reduce((a, b) => a + b, 0) / centsHistory.current.length;
      setPitch({ ...detectedPitch, cents: Math.round(avgCents) });
      return;
    }

    const prevCandidate = candidateRef.current;
    if (prevCandidate && sameNote(prevCandidate.pitch, detectedPitch)) {
      candidateRef.current = { pitch: detectedPitch, frames: prevCandidate.frames + 1 };
    } else {
      candidateRef.current = { pitch: detectedPitch, frames: 1 };
    }

    if (candidateRef.current.frames >= STABLE_FRAMES) {
      centsHistory.current = [detectedPitch.cents];
      setPitch({ ...detectedPitch, cents: Math.round(detectedPitch.cents) });
      candidateRef.current = null;
    }
  };

  const handleBuffer = (buffer: Float32Array) => {
    const sampleRate = 44100; 
    const { pitch: detectedPitch, rms } = detectPitchRobust(buffer, sampleRate);
    processAudioData(detectedPitch, rms);
  };

  const handleWebViewMessage = (event: any) => {
    try {
        const data = JSON.parse(event.nativeEvent.data);
        if (data.error) {
            console.error("WebView Tuner Error:", data.error);
            return;
        }
        processAudioData(data.pitch, data.rms);
    } catch (e) {
        console.error("Error parsing WebView message", e);
    }
  };

  const toggleTuner = async () => {
    if (listening) {
      if (Platform.OS === 'web') {
        Microphone.stop();
      } else {
        webViewRef.current?.injectJavaScript('window.stopTuner(); true;');
      }
      setListening(false);
      setPitch(null);
      setInputLevel(0);
      centsHistory.current = [];
    } else {
      setPermissionError(null);
      
      const hasPermission = await checkAndRequestPermission();
      if (!hasPermission) {
          setPermissionError("Permissão de microfone negada.");
          return;
      }

      try {
        if (Platform.OS === 'web') {
            await Microphone.start(handleBuffer);
            setListening(true);
        } else {
            // For mobile, start via WebView
            webViewRef.current?.injectJavaScript('window.startTuner(); true;');
            setListening(true);
        }
      } catch (err: any) {
        setPermissionError("Erro ao iniciar microfone: " + err.message);
        console.error(err);
      }
    }
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (Platform.OS === 'web') {
          Microphone.stop();
      }
    };
  }, []);

  useEffect(() => {
    stablePitchRef.current = pitch;
  }, [pitch]);

  // Visual Meter Calculation
  // Cents range: -50 to +50
  // Map -50 to -Width/2, +50 to +Width/2
  const meterWidth = 300;
  const needlePosition = useMemo(() => {
    if (!pitch) return 0;
    const clampedCents = Math.max(-50, Math.min(50, pitch.cents));
    // -50 -> -150px
    // 0 -> 0px
    // +50 -> +150px
    return (clampedCents / 50) * (meterWidth / 2);
  }, [pitch]);

  // Color based on tuning
  const tuningColor = useMemo(() => {
    if (!pitch) return theme.textSecondary;
    const absCents = Math.abs(pitch.cents);
    if (absCents < 5) return theme.success; // In tune
    if (absCents < 15) return theme.warning; // Close
    return theme.error; // Out
  }, [pitch, theme]);

  const inputLevelLabel = useMemo(() => {
    if (inputLevel < 0.05) return 'Sinal fraco';
    if (inputLevel < 0.8) return 'OK';
    return 'Muito alto (clipping)';
  }, [inputLevel]);

  const inputLevelColor = useMemo(() => {
    if (inputLevel < 0.05) return theme.warning;
    if (inputLevel < 0.8) return theme.success;
    return theme.error;
  }, [inputLevel, theme]);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar 
          barStyle={mode === 'dark' ? "light-content" : "dark-content"} 
          backgroundColor={theme.background} 
      />
      
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={28} color={theme.text} />
          <Text style={styles.backText}>Voltar</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Afinador</Text>
        <View style={{ width: 80 }} />{/* Spacer */}
      </View>

      <View style={styles.content}>
        
        {Platform.OS !== 'web' && (
            <View style={{ height: 0, width: 0, opacity: 0, position: 'absolute' }}>
                <WebView
                    ref={webViewRef}
                    originWhitelist={['*']}
                    source={{ html: TUNER_HTML }}
                    onMessage={handleWebViewMessage}
                    javaScriptEnabled={true}
                    mediaPlaybackRequiresUserAction={false}
                    allowsInlineMediaPlayback={true}
                />
            </View>
        )}

        {/* Note Display */}
        <View style={styles.noteContainer}>
           <Text style={[styles.noteText, { color: tuningColor }]}>
             {pitch ? pitch.noteName : '--'}
           </Text>
           <Text style={styles.octaveText}>
             {pitch ? pitch.octave : ''}
           </Text>
        </View>

        {/* Frequency & Cents */}
        <View style={styles.statsRow}>
           <Text style={styles.statText}>
             {pitch ? `${pitch.frequency.toFixed(1)} Hz` : '0.0 Hz'}
           </Text>
           <Text style={[styles.statText, { color: tuningColor }]}>
             {pitch ? `${pitch.cents > 0 ? '+' : ''}${pitch.cents} cents` : '0 cents'}
           </Text>
        </View>

        {/* Meter UI */}
        <View style={styles.meterContainer}>
           <View style={[styles.meterScale, { width: meterWidth, borderColor: theme.border }]}>
              {/* Center Marker */}
              <View style={[styles.centerMarker, { backgroundColor: theme.text }]} />
              
              {/* Needle */}
              {pitch && (
                <View 
                  style={[
                    styles.needle, 
                    { 
                      transform: [{ translateX: needlePosition }],
                      backgroundColor: tuningColor 
                    }
                  ]} 
                />
              )}
           </View>
           <View style={styles.meterLabels}>
              <Text style={styles.meterLabel}>b</Text>
              <Text style={styles.meterLabel}>#</Text>
           </View>
        </View>

        {/* Start/Stop Button */}
        <TouchableOpacity 
          style={[
            styles.actionButton, 
            { backgroundColor: listening ? theme.buttonStopBg : theme.buttonBg }
          ]}
          onPress={toggleTuner}
        >
          <Ionicons name={listening ? "mic-off" : "mic"} size={24} color="#FFF" />
          <Text style={styles.actionButtonText}>
            {listening ? "Parar" : "Iniciar"}
          </Text>
        </TouchableOpacity>

        {permissionError && (
          <View style={styles.errorContainer}>
             <Text style={styles.errorText}>{permissionError}</Text>
             <TouchableOpacity onPress={openSettings} style={styles.settingsBtn}>
                <Text style={styles.settingsBtnText}>Abrir Configurações</Text>
             </TouchableOpacity>
          </View>
        )}

        {/* DEBUG PANEL (Requested) */}
        <View style={styles.debugPanel}>
            <Text style={[styles.debugTitle, { color: theme.textSecondary }]}>DIAGNÓSTICO</Text>
            
            <View style={styles.debugRow}>
                <Text style={[styles.debugLabel, { color: theme.text }]}>Permissão:</Text>
                <Text style={[
                    styles.debugValue, 
                    { color: permissionStatus === 'granted' ? theme.success : theme.error }
                ]}>
                    {permissionStatus.toUpperCase()}
                </Text>
            </View>

            <View style={styles.debugRow}>
                <Text style={[styles.debugLabel, { color: theme.text }]}>Microfone:</Text>
                <Text style={[
                    styles.debugValue, 
                    { color: listening ? theme.success : theme.textSecondary }
                ]}>
                    {listening ? "ATIVO" : "PARADO"}
                </Text>
            </View>

            <View style={styles.debugRow}>
                <Text style={[styles.debugLabel, { color: theme.text }]}>Nível de Entrada:</Text>
                <View style={styles.levelBarContainer}>
                    <View 
                        style={[
                            styles.levelBarFill, 
                            { 
                                width: `${inputLevel * 100}%`,
                                backgroundColor: inputLevel > 0.05 ? theme.success : theme.textSecondary
                            }
                        ]} 
                    />
                </View>
                <Text style={[styles.debugValue, { color: inputLevelColor, marginLeft: 8 }]}>
                    {inputLevelLabel}
                </Text>
            </View>
        </View>

      </View>
    </SafeAreaView>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    width: 80,
  },
  backText: {
    color: theme.text,
    fontSize: 16,
    marginLeft: 4,
  },
  headerTitle: {
    color: theme.text,
    fontSize: 20,
    fontWeight: 'bold',
  },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  noteContainer: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginBottom: 20,
  },
  noteText: {
    fontSize: 120,
    fontWeight: 'bold',
  },
  octaveText: {
    fontSize: 40,
    color: theme.textSecondary,
    marginLeft: 8,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 20,
    marginBottom: 60,
  },
  statText: {
    fontSize: 18,
    color: theme.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  meterContainer: {
    alignItems: 'center',
    marginBottom: 60,
  },
  meterScale: {
    height: 4,
    backgroundColor: theme.border,
    borderRadius: 2,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  centerMarker: {
    width: 2,
    height: 20,
    position: 'absolute',
  },
  needle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    position: 'absolute',
    borderWidth: 2,
    borderColor: '#FFF',
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  meterLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: 300,
    marginTop: 10,
  },
  meterLabel: {
    color: theme.textSecondary,
    fontSize: 16,
    fontWeight: 'bold',
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 40,
    borderRadius: 50,
    gap: 10,
  },
  actionButtonText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: 'bold',
  },
  warningBox: {
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
    padding: 16,
    borderRadius: 8,
    marginBottom: 20,
    flexDirection: 'row',
    gap: 12,
    maxWidth: 400,
  },
  warningText: {
    color: theme.warning,
    flex: 1,
    fontSize: 14,
  },
errorContainer: {
      marginTop: 20,
      alignItems: 'center',
  },
  errorText: {
    color: theme.error,
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 10,
  },
  settingsBtn: {
      padding: 10,
      backgroundColor: theme.surface,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: theme.border,
  },
  settingsBtnText: {
      color: theme.text,
  },
  debugPanel: {
      marginTop: 40,
      width: '100%',
      padding: 15,
      backgroundColor: theme.surface,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: theme.border,
  },
  debugTitle: {
      fontSize: 12,
      fontWeight: 'bold',
      marginBottom: 10,
      textAlign: 'center',
  },
  debugRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 8,
  },
  debugLabel: {
      fontSize: 14,
  },
  debugValue: {
      fontSize: 14,
      fontWeight: 'bold',
  },
  levelBarContainer: {
      width: 150,
      height: 10,
      backgroundColor: theme.border,
      borderRadius: 5,
      overflow: 'hidden',
  },
  levelBarFill: {
      height: '100%',
      backgroundColor: theme.success,
  }
});
