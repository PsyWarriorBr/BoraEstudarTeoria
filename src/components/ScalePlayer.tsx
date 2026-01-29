import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import { SYNTH_HTML } from '../lib/synth';
import { webSynth } from '../lib/audio';
import { NOTES } from '../lib/constants';
import { useTheme } from '../lib/themeContext';
import { ThemeColors } from '../lib/theme';

interface Props {
  sequence: number[]; // Array of MIDI notes
  onTick?: (index: number) => void;
  onPlayStateChange?: (isPlaying: boolean) => void;
  compact?: boolean;
}

export type ExecutionMode = 'up' | 'down' | 'pingpong';

export default function ScalePlayer({ sequence, onTick, onPlayStateChange, compact = false }: Props) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme, compact), [theme, compact]);

  // State
  const [bpm, setBpm] = useState(120);
  const [mode, setMode] = useState<ExecutionMode>('pingpong');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentNoteIndex, setCurrentNoteIndex] = useState<number | null>(null);

  // Refs for Scheduler (Source of Truth)
  const bpmRef = useRef(bpm);
  const modeRef = useRef(mode);
  const isPlayingRef = useRef(isPlaying);
  const timerRef = useRef<any>(null); // Store timer ID
  const indexRef = useRef(0);
  const directionRef = useRef(1); // 1 = up, -1 = down
  const notesRef = useRef<number[]>([]);
  const webViewRef = useRef<WebView>(null);

  // Sync State to Refs
  useEffect(() => { bpmRef.current = bpm; }, [bpm]);
  useEffect(() => { modeRef.current = mode; }, [mode]);
  useEffect(() => { 
    isPlayingRef.current = isPlaying;
    if (onPlayStateChange) onPlayStateChange(isPlaying);
  }, [isPlaying, onPlayStateChange]);
  
  // Sync Sequence to Refs (Handle Shape Change)
  useEffect(() => {
    // If sequence changed, we must restart logic or at least update notes
    const oldLen = notesRef.current.length;
    notesRef.current = sequence;
    
    if (isPlayingRef.current) {
        // Option A: Stop and Restart automatically
        console.log('UI: Sequence changed, restarting...');
        stopScheduler();
        
        // Short delay to ensure clean state then restart
        timerRef.current = setTimeout(() => {
             startScheduler();
        }, 100);
    }
  }, [sequence]); // Dependency on sequence array

  // --- Scheduler Logic ---

  const playNote = (noteIndex: number) => {
      const midi = notesRef.current[noteIndex];
      if (midi === undefined) return;

      // 1. Update UI
      setCurrentNoteIndex(noteIndex);
      if (onTick) onTick(noteIndex);

      // 2. Produce Sound
      if (Platform.OS === 'web') {
          webSynth.playTone(midi);
      } else {
          webViewRef.current?.postMessage(JSON.stringify({ 
              command: 'PLAY_TONE', 
              note: midi 
          }));
      }
  };

  const scheduleNextTick = () => {
      if (!isPlayingRef.current) return;

      // Calculate Interval based on CURRENT BPM
      const intervalMs = 60000 / bpmRef.current;
      
      timerRef.current = setTimeout(() => {
          if (!isPlayingRef.current) return;

          // 1. Play Current Note
          playNote(indexRef.current);

          // 2. Calculate Next Index based on CURRENT Mode
          const len = notesRef.current.length;
          const currentMode = modeRef.current;
          let nextIndex = indexRef.current;

          if (currentMode === 'up') {
              nextIndex++;
              if (nextIndex >= len) nextIndex = 0;
          } else if (currentMode === 'down') {
              nextIndex--;
              if (nextIndex < 0) nextIndex = len - 1;
          } else if (currentMode === 'pingpong') {
              nextIndex += directionRef.current;
              
              if (nextIndex >= len) {
                  // Hit top
                  if (len > 1) {
                      nextIndex = len - 2;
                      directionRef.current = -1;
                  } else {
                      nextIndex = 0;
                  }
              } else if (nextIndex < 0) {
                  // Hit bottom
                  if (len > 1) {
                      nextIndex = 1;
                      directionRef.current = 1;
                  } else {
                      nextIndex = 0;
                  }
              }
          }
          
          // Update Index Ref
          indexRef.current = nextIndex;

          // 3. Schedule Recursive
          scheduleNextTick();

      }, intervalMs);
  };

  const startScheduler = async () => {
      if (notesRef.current.length === 0) return;
      
      // Initialize Audio Context (Web)
      if (Platform.OS === 'web') {
          await webSynth.init();
      }

      // Reset State
      setIsPlaying(true);
      isPlayingRef.current = true;
      
      // Initial Index Setup
      if (modeRef.current === 'down') {
          indexRef.current = notesRef.current.length - 1;
      } else {
          indexRef.current = 0;
      }
      directionRef.current = 1;

      // Play First Note Immediately
      playNote(indexRef.current);
      
      // Prepare next index
      // (Logic same as loop, but we need to advance ONCE after first note to not repeat it immediately if we just used setTimeout 0)
      // Actually, standard way is: Play -> Wait -> Play Next.
      // So we just scheduled next tick.
      
      // Advance index for the NEXT tick
      const len = notesRef.current.length;
      if (modeRef.current === 'up') {
          indexRef.current++; 
          if (indexRef.current >= len) indexRef.current = 0;
      } else if (modeRef.current === 'down') {
          indexRef.current--; 
          if (indexRef.current < 0) indexRef.current = len - 1;
      } else if (modeRef.current === 'pingpong') {
           // If len > 1, next is 1. If len=1, next is 0.
           if (len > 1) indexRef.current = 1;
           else indexRef.current = 0;
           directionRef.current = 1;
      }

      scheduleNextTick();
  };

  const stopScheduler = useCallback(() => {
      console.log('UI: Stopping Scheduler');
      
      // Clear Timer
      if (timerRef.current) {
          clearTimeout(timerRef.current);
          timerRef.current = null;
      }

      // Update State
      setIsPlaying(false);
      isPlayingRef.current = false;
      setCurrentNoteIndex(null);
      if (onTick) onTick(-1);
      
      // Stop Engine (Web only needs to stop if it was holding a note, but playTone is fire-and-forget envelope)
      // Native might need STOP to clear any pending things
      if (Platform.OS !== 'web') {
           webViewRef.current?.postMessage(JSON.stringify({ command: 'STOP' }));
      }
  }, [onTick]);

  // --- Handlers ---

  const handlePlay = () => {
      if (isPlayingRef.current) return;
      startScheduler();
  };

  const handleStop = () => {
      stopScheduler();
  };

  // Cleanup on unmount
  useEffect(() => {
      return () => {
          stopScheduler();
      };
  }, [stopScheduler]);

  const handleMessage = (event: any) => {
      // Only for logging/debugging from WebView
      // The tick logic is now HERE in RN, so we don't expect TICK messages from WebView anymore
      // unless we left legacy code running.
  };

  const changeBpm = (delta: number) => {
      setBpm(prev => Math.max(40, Math.min(1000, prev + delta)));
  };
  
  const changeMode = (m: ExecutionMode) => {
      setMode(m);
  };

  const currentNoteName = currentNoteIndex !== null && sequence[currentNoteIndex] 
      ? NOTES[sequence[currentNoteIndex] % 12] 
      : null;

  if (compact) {
    return (
      <View style={styles.container}>
        {Platform.OS !== 'web' && (
            <View style={{ height: 0, width: 0, opacity: 0 }}>
              <WebView
                  ref={webViewRef}
                  originWhitelist={['*']}
                  source={{ html: SYNTH_HTML }}
                  onMessage={handleMessage}
                  javaScriptEnabled={true}
              />
            </View>
        )}
        
        <View style={styles.compactRow}>
            <View style={styles.compactButtonGroup}>
                <TouchableOpacity 
                    style={[styles.playButtonCompact, isPlaying && styles.disabledButton]} 
                    onPress={handlePlay}
                    disabled={isPlaying}
                >
                    <Ionicons name="play" size={16} color="white" />
                </TouchableOpacity>
                <TouchableOpacity 
                    style={[styles.stopButtonCompact]} 
                    onPress={handleStop}
                >
                    <Ionicons name="square" size={14} color="white" />
                </TouchableOpacity>
            </View>
            <View style={styles.compactBpmContainer}>
                <TouchableOpacity style={styles.compactBpmBtn} onPress={() => changeBpm(-5)}>
                    <Text style={styles.compactBpmBtnText}>-</Text>
                </TouchableOpacity>
                <Text style={styles.compactBpmDisplay}>{bpm}</Text>
                <TouchableOpacity style={styles.compactBpmBtn} onPress={() => changeBpm(5)}>
                    <Text style={styles.compactBpmBtnText}>+</Text>
                </TouchableOpacity>
                <Text style={styles.compactLabel}>BPM</Text>
            </View>
            <View style={styles.compactModeContainer}>
                <TouchableOpacity 
                    style={[styles.compactSegment, mode === 'pingpong' && styles.compactSegmentActive]}
                    onPress={() => changeMode('pingpong')}
                >
                    <Text style={[styles.compactSegmentText, mode === 'pingpong' && styles.compactSegmentTextActive]}>A/D</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                    style={[styles.compactSegment, mode === 'up' && styles.compactSegmentActive]}
                    onPress={() => changeMode('up')}
                >
                    <Text style={[styles.compactSegmentText, mode === 'up' && styles.compactSegmentTextActive]}>Asc</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                    style={[styles.compactSegment, mode === 'down' && styles.compactSegmentActive]}
                    onPress={() => changeMode('down')}
                >
                    <Text style={[styles.compactSegmentText, mode === 'down' && styles.compactSegmentTextActive]}>Desc</Text>
                </TouchableOpacity>
            </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Reprodutor de Escala</Text>
        <Text style={styles.headerIcon}>🎵</Text>
      </View>

      {Platform.OS !== 'web' && (
          <View style={{ height: 0, width: 0, opacity: 0 }}>
            <WebView
                ref={webViewRef}
                originWhitelist={['*']}
                source={{ html: SYNTH_HTML }}
                onMessage={handleMessage}
                javaScriptEnabled={true}
            />
          </View>
      )}


      <View style={styles.statusRow}>
          <Text style={styles.statusText}>
              Status: <Text style={{ color: isPlaying ? '#22c55e' : '#888' }}>{isPlaying ? 'Tocando' : 'Parado'}</Text>
          </Text>
          {currentNoteName && (
              <Text style={styles.noteText}>Nota atual: {currentNoteName}</Text>
          )}
      </View>

      <View style={styles.controlsRow}>
        <View style={styles.buttonsGroup}>
            <TouchableOpacity 
                style={[styles.playButton, isPlaying && styles.disabledButton]} 
                onPress={handlePlay}
                disabled={isPlaying}
            >
                <Text style={styles.buttonText}>Tocar</Text>
            </TouchableOpacity>

            <TouchableOpacity 
                style={[styles.stopButton]} 
                onPress={handleStop}
            >
                <Text style={styles.buttonText}>Parar</Text>
            </TouchableOpacity>
        </View>

        <View style={styles.bpmGroup}>
            <Text style={styles.sectionLabel}>Velocidade (BPM)</Text>
            <View style={styles.bpmContainer}>
                <TouchableOpacity style={styles.bpmBtn} onPress={() => changeBpm(-10)}>
                    <Text style={styles.bpmBtnText}>-10</Text>
                </TouchableOpacity>
                <Text style={styles.bpmDisplay}>{bpm}</Text>
                <TouchableOpacity style={styles.bpmBtn} onPress={() => changeBpm(10)}>
                    <Text style={styles.bpmBtnText}>+10</Text>
                </TouchableOpacity>
            </View>
        </View>
      </View>
      
      <View style={styles.modeContainer}>
          <Text style={styles.sectionLabel}>Modo de execução</Text>
          <View style={styles.segmentRow}>
            <TouchableOpacity 
                style={[styles.segmentItem, mode === 'pingpong' && styles.segmentItemActive]}
                onPress={() => changeMode('pingpong')}
            >
                <Text style={[styles.segmentText, mode === 'pingpong' && styles.segmentTextActive]}>Asc/Desc</Text>
            </TouchableOpacity>

            <TouchableOpacity 
                style={[styles.segmentItem, mode === 'up' && styles.segmentItemActive]}
                onPress={() => changeMode('up')}
            >
                <Text style={[styles.segmentText, mode === 'up' && styles.segmentTextActive]}>Loop Asc</Text>
            </TouchableOpacity>

            <TouchableOpacity 
                style={[styles.segmentItem, mode === 'down' && styles.segmentItemActive]}
                onPress={() => changeMode('down')}
            >
                <Text style={[styles.segmentText, mode === 'down' && styles.segmentTextActive]}>Loop Desc</Text>
            </TouchableOpacity>
          </View>
      </View>
    </View>
  );
}

const createStyles = (theme: ThemeColors, compact: boolean) => StyleSheet.create({
  container: {
    padding: compact ? 8 : 14,
    backgroundColor: theme.card, 
    borderRadius: compact ? 12 : 18,
    borderWidth: 1,
    borderColor: theme.border,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: compact ? 4 : 12,
    shadowOffset: { width: 0, height: compact ? 2 : 6 },
    elevation: 2
  },
  // Compact Styles
  compactRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
  },
  compactButtonGroup: {
      flexDirection: 'row',
      gap: 6,
      alignItems: 'center',
  },
  playButtonCompact: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: theme.success,
      alignItems: 'center',
      justifyContent: 'center',
  },
  stopButtonCompact: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: theme.error,
      alignItems: 'center',
      justifyContent: 'center',
  },
  compactBpmContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: theme.surface,
      borderRadius: 16,
      padding: 2,
      borderWidth: 1,
      borderColor: theme.border,
      height: 32,
  },
  compactLabel: {
      fontSize: 10,
      color: theme.textSecondary,
      marginRight: 6,
      marginLeft: 2,
      fontWeight: '600',
  },
  compactBpmBtn: {
      width: 24,
      height: 26,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.chipBg,
      borderRadius: 13,
  },
  compactBpmBtnText: {
      fontSize: 14,
      color: theme.text,
      fontWeight: 'bold',
  },
  compactBpmDisplay: {
      fontSize: 12,
      fontWeight: 'bold',
      color: theme.text,
      minWidth: 30,
      textAlign: 'center',
  },
  compactModeContainer: {
      flexDirection: 'row',
      backgroundColor: theme.surface,
      borderRadius: 8,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: theme.border,
      height: 32,
  },
  compactSegment: {
      paddingHorizontal: 8,
      alignItems: 'center',
      justifyContent: 'center',
      borderRightWidth: 1,
      borderRightColor: theme.border,
  },
  compactSegmentActive: {
      backgroundColor: theme.primary,
  },
  compactSegmentText: {
      fontSize: 10,
      color: theme.textSecondary,
      fontWeight: '600',
  },
  compactSegmentTextActive: {
      color: '#fff',
  },
  // End Compact Styles
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8
  },
  title: {
    color: theme.text,
    fontSize: 16,
    fontWeight: '600'
  },
  headerIcon: {
    fontSize: 18,
    color: theme.text,
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 15,
    backgroundColor: theme.background,
    padding: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.border
  },
  statusText: {
    color: theme.textSecondary,
    fontSize: 14,
  },
  noteText: {
    color: theme.noteText,
    fontSize: 14,
    fontWeight: 'bold'
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 15,
    flexWrap: 'wrap',
    gap: 12,
  },
  buttonsGroup: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  playButton: {
    backgroundColor: theme.success,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 10,
    minWidth: 80,
    flex: 1,
    alignItems: 'center',
  },
  stopButton: {
    backgroundColor: theme.error,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 10,
    minWidth: 80,
    flex: 1,
    alignItems: 'center',
  },
  disabledButton: {
    backgroundColor: theme.chipBg,
    opacity: 0.5,
  },
  buttonText: {
    color: theme.buttonText,
    fontWeight: '600',
    fontSize: 14,
  },
  bpmGroup: {
    alignItems: 'center',
  },
  sectionLabel: {
    color: theme.textSecondary,
    fontSize: 12,
    marginBottom: 6,
    letterSpacing: 0.5
  },
  bpmContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.background,
    borderRadius: 10,
    paddingVertical: 4,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: theme.border
  },
  bpmBtn: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    backgroundColor: theme.chipBg,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.border
  },
  bpmBtnText: {
    color: theme.text,
    fontSize: 14,
    fontWeight: '600',
  },
  bpmDisplay: {
    color: theme.text,
    fontSize: 18,
    fontWeight: 'bold',
    marginHorizontal: 14,
    minWidth: 44,
    textAlign: 'center',
  },
  modeContainer: {
    marginTop: 5
  },
  modeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 5
  },
  modeChip: {
    flexGrow: 1,
    minWidth: '30%',
    paddingVertical: 8,
    borderRadius: 4,
    backgroundColor: theme.chipBg,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: 'center'
  },
  modeChipActive: {
    backgroundColor: theme.chipSelectedBg,
    borderColor: theme.chipSelectedBg,
  },
  modeText: {
    color: theme.chipText,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  modeTextActive: {
    color: theme.chipSelectedText,
    fontSize: 12,
    fontWeight: '700'
  },
  segmentRow: {
    flexDirection: 'row',
    backgroundColor: theme.background,
    borderRadius: 8,
    padding: 2,
    borderWidth: 1,
    borderColor: theme.border,
  },
  segmentItem: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 6,
  },
  segmentItemActive: {
    backgroundColor: theme.chipSelectedBg,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '500',
    color: theme.textSecondary,
  },
  segmentTextActive: {
    color: theme.chipSelectedText,
    fontWeight: '700',
  },
});
