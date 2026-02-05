import React, { useState, useEffect, useRef, useCallback, useMemo, forwardRef, useImperativeHandle } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NOTES } from '../lib/constants';
import { useTheme } from '../lib/themeContext';
import { ThemeColors } from '../lib/theme';
import { audioEngine } from '../lib/audio';
import { playCountIn, stopCountIn } from '../lib/countInPlayer';
import * as Tone from 'tone';

interface Props {
  sequence: number[]; // Array of MIDI notes
  onTick?: (index: number) => void;
  onPlayStateChange?: (isPlaying: boolean) => void;
  compact?: boolean;
  forcedMode?: ExecutionMode; // Allow parent to force a mode (e.g. 'up' for Arpeggios)
}

export type ExecutionMode = 'up' | 'down' | 'pingpong';

interface NoteDisplayHandle {
    setNote: (noteName: string | null) => void;
}

const NoteDisplay = forwardRef<NoteDisplayHandle, { style: any }>((props, ref) => {
    const [noteName, setNoteName] = useState<string | null>(null);

    useImperativeHandle(ref, () => ({
        setNote: (name) => setNoteName(name)
    }));

    if (!noteName) return null;

    return (
        <Text style={props.style}>Nota atual: {noteName}</Text>
    );
});

const ScalePlayer = ({ sequence, onTick, onPlayStateChange, compact = false, forcedMode }: Props) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme, compact), [theme, compact]);

  // State
  const [bpm, setBpm] = useState(120);
  const [internalMode, setInternalMode] = useState<ExecutionMode>('pingpong');
  
  // Use forcedMode if provided, otherwise internal state
  const mode = forcedMode || internalMode;

  const [isPlaying, setIsPlaying] = useState(false);
  const [isCountingIn, setIsCountingIn] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  
  // Ref for isolated UI updates (Performance Optimization)
  const noteDisplayRef = useRef<NoteDisplayHandle>(null);

  // Refs for Scheduler (Source of Truth)
  const bpmRef = useRef(bpm);
  const modeRef = useRef(mode);
  const isPlayingRef = useRef(isPlaying);
  const isCountingInRef = useRef(isCountingIn);
  const isLoadingRef = useRef(isLoading);
  const schedulerTimerRef = useRef<any>(null); // Store setInterval ID
  const indexRef = useRef(0);
  const directionRef = useRef(1); // 1 = up, -1 = down
  const notesRef = useRef<number[]>([]);
  const nextNoteTimeRef = useRef(0); // The time the next note is due
  const onTickRef = useRef(onTick);
  const currentRunIdRef = useRef(0); // Prevent race conditions

  // Sync State to Refs
  useEffect(() => {
    bpmRef.current = bpm;
    modeRef.current = mode;
    onTickRef.current = onTick;
  }, [bpm, mode, onTick]);
  useEffect(() => { 
    isPlayingRef.current = isPlaying;
    isCountingInRef.current = isCountingIn;
    isLoadingRef.current = isLoading;
    if (onPlayStateChange) onPlayStateChange(isPlaying);
  }, [isPlaying, isCountingIn, isLoading, onPlayStateChange]);
  
  // Sync Sequence to Refs (Handle Shape Change)
  useEffect(() => {
    // Always update the notes ref immediately
    notesRef.current = sequence;
    
    if (isPlayingRef.current) {
        console.log('UI: Sequence changed, updating playback refs (no restart)');
        // Optional: Reset index to 0 if we want to restart the pattern
        // But for smooth transitions, we might just let it continue.
        // Let's reset to 0 to be safe and consistent.
        indexRef.current = 0;
        
        // No need to stop/start scheduler!
        // The scheduler loop reads notesRef.current dynamically.
    }
  }, [sequence]); // Dependency on sequence array

  // --- Scheduler Logic ---

  // Unmount Check
  const isMounted = useRef(true);
  useEffect(() => {
    isMounted.current = true;
    return () => { isMounted.current = false; };
  }, []);

  // The Look-ahead Scheduler
  const scheduleAheadTime = 0.1; // Schedule audio 100ms ahead
  const lookahead = 25.0; // Check every 25ms

  // Platform-agnostic time provider
  const getNow = () => {
      return audioEngine.now();
  };

  const playNylonMidi = (midi: number, time?: number) => {
      audioEngine.playNote(midi, 127, time);
  };

  const scheduler = useCallback(() => {
      // While there are notes that will need to play before the next interval,
      // schedule them and advance the pointer.
      const now = getNow();
      
      // Safety break to prevent infinite loops if nextNoteTimeRef is too far behind
      let iterations = 0;
      while (nextNoteTimeRef.current < now + scheduleAheadTime && iterations < 50) {
          scheduleNote(indexRef.current, nextNoteTimeRef.current);
          advanceIndex();
          iterations++;
      }
  }, []);

  const scheduleNote = (noteIndex: number, time: number) => {
      if (!isMounted.current) return;
      const midi = notesRef.current[noteIndex];
      if (midi === undefined) return;

      // 1. Schedule Sound
      // On Web: Tone.js uses 'time' to schedule precisely.
      // On Native: We play immediately if time is close to now, or use setTimeout?
      // Since native player implementation ignores 'time', we should only call it when it's time to play.
      // BUT, the scheduler loop runs ahead of time.
      
      if (Platform.OS === 'web') {
          playNylonMidi(midi, time);
      } else {
          // Native: Use setTimeout to delay the play until the correct time
          const now = getNow();
          const delayMs = Math.max(0, (time - now) * 1000);
          
          setTimeout(() => {
              if (isMounted.current && isPlayingRef.current) {
                  playNylonMidi(midi); // Play immediately
              }
          }, delayMs);
      }

      // 2. Schedule UI Update (synced with audio time)
      const now = getNow();
      const delayMs = Math.max(0, (time - now) * 1000);
      
      setTimeout(() => {
          if (!isMounted.current) return;
          const noteName = NOTES[midi % 12];
          noteDisplayRef.current?.setNote(noteName);
          if (onTickRef.current) onTickRef.current(noteIndex);
      }, delayMs);
  };

  const advanceIndex = () => {
      const secondsPerBeat = 60.0 / bpmRef.current;
      nextNoteTimeRef.current += secondsPerBeat;

      // Calculate Next Index based on CURRENT Mode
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
  };

  const startScheduler = async () => {
      console.log('UI: startScheduler called');
      if (notesRef.current.length === 0) return;
      if (isLoadingRef.current || isCountingInRef.current) {
          console.log('UI: startScheduler ignored (busy)');
          return;
      }
      
      // Increment Run ID to invalidate any previous pending operations
      const runId = ++currentRunIdRef.current;

      isLoadingRef.current = true;
      setIsLoading(true);

      // Stop any existing sounds/loops immediately
      stopCountIn();
      audioEngine.stopAll();

      // Ensure Audio Context is running (Mobile Safari)
      if (Platform.OS === 'web' && Tone.context.state !== 'running') {
          await Tone.start();
          if (runId !== currentRunIdRef.current) return;
      }

      // Initialize Audio Engine
      await audioEngine.init();
      if (runId !== currentRunIdRef.current) return;
      if (!isLoadingRef.current) return;
      
      // Pre-load ALL notes in the sequence to prevent stuttering on first play
      if (notesRef.current.length > 0) {
          await audioEngine.preloadNotes(notesRef.current);
          if (runId !== currentRunIdRef.current) return;
          if (!isMounted.current || !isLoadingRef.current) return;
          // Allow CPU/Audio engine to settle after loading burst
          await new Promise(r => setTimeout(r, 200));
          if (runId !== currentRunIdRef.current) return;
          if (!isMounted.current || !isLoadingRef.current) return;
      }

      setIsLoading(false);
      
      // Count-in Phase
      if (runId !== currentRunIdRef.current) return;
      
      setIsCountingIn(true);
      isCountingInRef.current = true;
      
      console.log('UI: Starting Count-In');
      await playCountIn();
      
      if (runId !== currentRunIdRef.current) {
          console.log('UI: Scheduler aborted after count-in (Run ID mismatch)');
          return;
      }
      
      setIsCountingIn(false);
      isCountingInRef.current = false;
      
      noteDisplayRef.current?.setNote(null); // Clear notes
      
      // Double-check runId before playing
      if (runId !== currentRunIdRef.current) return;

      if (!isMounted.current) return;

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

      // Initialize timing
      // Start slightly in the future to allow for scheduling processing
      nextNoteTimeRef.current = getNow() + 0.1;

      // Start the look-ahead loop
      // Defensive: Clear any existing interval just in case
      if (schedulerTimerRef.current) {
          console.warn('UI: Clearing existing scheduler interval before starting new one');
          clearInterval(schedulerTimerRef.current);
      }
      
      console.log(`UI: Starting Scheduler Loop (RunID: ${runId})`);
      schedulerTimerRef.current = setInterval(scheduler, lookahead);
  };

  const stopScheduler = useCallback((isUnmounting = false) => {
      console.log('UI: Stopping Scheduler');
      
      // Invalidate any pending startScheduler operations
      currentRunIdRef.current++;

      // Clear Interval
      if (schedulerTimerRef.current) {
          clearInterval(schedulerTimerRef.current);
          schedulerTimerRef.current = null;
      }

      // Cancel Tone.Draw scheduled events
      if (Tone.Draw && typeof Tone.Draw.cancel === 'function') {
        Tone.Draw.cancel();
      }

      // Stop Sound
      stopCountIn();
      audioEngine.stopAll(); // Always stop audio

      // Update State
      if (!isUnmounting) {
          setIsPlaying(false);
          setIsLoading(false);
          setIsCountingIn(false);
          
          // Reset Refs
          isPlayingRef.current = false;
          isLoadingRef.current = false;
          isCountingInRef.current = false;
          
          if (onPlayStateChange) onPlayStateChange(false);
          
          noteDisplayRef.current?.setNote(null);
          if (onTickRef.current) onTickRef.current(-1);
      }
  }, [onPlayStateChange]);

  // --- Handlers ---

  const handlePlay = () => {
      console.log('UI: handlePlay pressed');
      if (isPlayingRef.current || isCountingInRef.current || isLoadingRef.current) {
          console.log('UI: handlePlay ignored (busy)', { 
              playing: isPlayingRef.current, 
              counting: isCountingInRef.current, 
              loading: isLoadingRef.current 
          });
          return;
      }
      startScheduler();
  };

  const handleStop = () => {
      stopScheduler();
  };

  // Cleanup on unmount
  useEffect(() => {
      return () => {
          stopScheduler(true);
      };
  }, [stopScheduler]);

  const changeBpm = (delta: number) => {
      setBpm(prev => Math.max(40, Math.min(1000, prev + delta)));
  };
  
  const changeMode = (m: ExecutionMode) => {
      setMode(m);
  };

  if (compact) {
    return (
      <View style={styles.container}>
        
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


      <View style={styles.statusRow}>
          <Text style={styles.statusText}>
              Status: <Text style={{ color: isPlaying ? '#22c55e' : isCountingIn ? '#eab308' : isLoading ? '#3b82f6' : '#888' }}>
                {isPlaying ? 'Tocando' : isCountingIn ? 'Contagem...' : isLoading ? 'Carregando...' : 'Parado'}
              </Text>
          </Text>
          <NoteDisplay ref={noteDisplayRef} style={styles.noteText} />
      </View>

      <View style={styles.controlsRow}>
        <View style={styles.buttonsGroup}>
            <TouchableOpacity 
                style={[styles.playButton, (isPlaying || isCountingIn || isLoading) && styles.disabledButton]} 
                onPress={handlePlay}
                disabled={isPlaying || isCountingIn || isLoading}
            >
                {isLoading ? (
                    <ActivityIndicator color="white" />
                ) : (
                    <Text style={styles.buttonText}>Tocar</Text>
                )}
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

export default React.memo(ScalePlayer);

const createStyles = (theme: ThemeColors, compact: boolean) => StyleSheet.create({
  container: {
    padding: compact ? 8 : 20,
    backgroundColor: theme.card, 
    borderRadius: compact ? 12 : 18,
    borderWidth: 1,
    borderColor: theme.border,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: compact ? 4 : 12,
    shadowOffset: { width: 0, height: compact ? 2 : 6 },
    elevation: 2,
    flex: 1,
    justifyContent: 'space-between'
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
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 24,
    marginBottom: 15,
  },
  buttonsGroup: {
    flexDirection: 'row',
    gap: 16,
    justifyContent: 'center',
  },
  playButton: {
    backgroundColor: theme.success,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    minWidth: 100,
    flex: 1,
    alignItems: 'center',
  },
  stopButton: {
    backgroundColor: theme.error,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    minWidth: 100,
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
    borderRadius: 6
  },
  bpmBtnText: {
    color: theme.text,
    fontWeight: 'bold',
    fontSize: 16
  },
  bpmDisplay: {
    fontSize: 18,
    fontWeight: 'bold',
    color: theme.text,
    minWidth: 60,
    textAlign: 'center'
  },
  modeContainer: {
      marginTop: 10,
  },
  segmentRow: {
      flexDirection: 'row',
      backgroundColor: theme.surface,
      borderRadius: 10,
      padding: 4,
      borderWidth: 1,
      borderColor: theme.border
  },
  segmentItem: {
      flex: 1,
      paddingVertical: 8,
      alignItems: 'center',
      borderRadius: 8,
  },
  segmentItemActive: {
      backgroundColor: theme.primary,
  },
  segmentText: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.textSecondary,
  },
  segmentTextActive: {
      color: '#fff',
  }
});
