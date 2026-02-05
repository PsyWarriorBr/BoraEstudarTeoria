import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Switch, SafeAreaView, useWindowDimensions, StatusBar, Platform, Dimensions } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';
import { Ionicons } from '@expo/vector-icons';
import { NOTES } from '../lib/constants';
import { MODES, generate3NPS, getFretMidi } from '../lib/music';
import { getPentatonicScale, PentatonicType, getPentatonicBlueNote } from '../lib/pentatonic';
import { generate2NPS, transposePositions } from '../lib/generateShape2NPS';
import { getHarmonicField, ChordType } from '../lib/harmony';
import { getModeSpelling, getPentatonicSpelling, AccidentalPreference, getChromaticName } from '../lib/noteSpelling';
import FretboardGrid, { FretboardGridRef } from '../components/FretboardGrid';
import ScalePlayer from '../components/ScalePlayer';
import PentatonicHelp from '../components/PentatonicHelp';
import { useTheme } from '../lib/themeContext';
import { ThemeColors } from '../lib/theme';
import { AccordionItem, TabControl } from '../components/ResponsiveLayout';
import { audioEngine } from '../lib/audio';
import { getChordMidiNotes } from '../lib/midiUtils';
import PentatonicSimpleMode from '../components/PentatonicSimpleMode';
import PentatonicHarmonyMode from '../components/PentatonicHarmonyMode';

export default function MainScreen(props: { onNavigateToTuner: () => void }) {
  const { onNavigateToTuner } = props;
  const { width, height } = useWindowDimensions();
  const isWeb = Platform.OS === 'web';
  const isWideWeb = isWeb && width >= 1100;
  
  const isLandscape = width > height;
  const isMobile = width < 768; 
  // New Definition: Mobile Landscape (height constraint is key)
  // Increased threshold to 600 to catch large phones in landscape
  const isMobileLandscape = isLandscape && height < 600; 
  const isPortrait = !isLandscape;

  const { theme, mode, toggleMode } = useTheme();
  const styles = useMemo(() => createStyles(theme, isLandscape, isWeb, isWideWeb, isMobile, isMobileLandscape), [theme, isLandscape, isWeb, isWideWeb, isMobile, isMobileLandscape]);

  // Refs
  const fretboardRef = React.useRef<FretboardGridRef>(null);
  const portraitScrollRef = React.useRef<ScrollView>(null);
  const landscapeScrollRef = React.useRef<ScrollView>(null);
  
  // Unmount Check
  const isMounted = React.useRef(true);
  useEffect(() => {
    isMounted.current = true;
    async function configureOrientation() {
      if (Platform.OS !== 'web') {
        try {
          // Allow rotation on all devices (Phones & Tablets)
          // This allows the user to switch between Portrait and Landscape (Split View) 
          // simply by rotating the device.
          await ScreenOrientation.unlockAsync();
        } catch (e) {
          console.warn('ScreenOrientation configuration failed', e);
        }
      }
    }
    configureOrientation();
    
    // Pre-initialize audio samples in background
    audioEngine.init().catch((err: unknown) => console.warn('Background audio init failed:', err));

    return () => { isMounted.current = false; };
  }, []);

  const [rootNoteIndex, setRootNoteIndex] = useState(0); // C
  const [modeIndex, setModeIndex] = useState(0);
  const [harmonicFieldType, setHarmonicFieldType] = useState<ChordType>('triad');
  const [selectedChordIndex, setSelectedChordIndex] = useState<number | null>(null); // Ionian
  const [scaleType, setScaleType] = useState<'diatonic' | 'pentatonic' | 'arpeggio'>('diatonic');
  const [pentatonicSubType, setPentatonicSubType] = useState<PentatonicType>('major');
  const [pentatonicPattern, setPentatonicPattern] = useState(1);
  const [showBlueNote, setShowBlueNote] = useState(false);
  const [showOctaveRepetition, setShowOctaveRepetition] = useState(false);
  const [accidentalPreference, setAccidentalPreference] = useState<AccidentalPreference>('sharp');
  const [showAllNotes, setShowAllNotes] = useState(false);
  const [isPlayerRunning, setIsPlayerRunning] = useState(false);
  
  // Layout State
  const [expandedSection, setExpandedSection] = useState<string | null>('config');
  const [activeTab, setActiveTab] = useState<string>('config');
  const [pentatonicTab, setPentatonicTab] = useState<'simple' | 'harmony'>('simple');
  const [isWebFullscreen, setIsWebFullscreen] = useState(false);

  const toggleFullscreen = async () => {
    if (isWeb) {
        if (!document.fullscreenElement) {
            await document.documentElement.requestFullscreen().catch((e: unknown) => console.log(e));
        } else {
            await document.exitFullscreen().catch((e: unknown) => console.log(e));
        }
    } else {
        try {
            if (isLandscape) {
                 await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
            } else {
                 await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
            }
        } catch (e) {
            console.warn('Orientation lock failed', e);
        }
    }
  };

  useEffect(() => {
    if (isWeb) {
      const handleFullscreenChange = () => {
        setIsWebFullscreen(!!document.fullscreenElement);
      };
      document.addEventListener('fullscreenchange', handleFullscreenChange);
      return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
    }
  }, [isWeb]);

  // Logic
  const spelling = useMemo(() => {
    if (scaleType === 'pentatonic') {
        return getPentatonicSpelling(rootNoteIndex, pentatonicSubType, accidentalPreference);
    }
    // For Arpeggio, always use Ionian (Mode 0) as base context
    const effectiveMode = scaleType === 'arpeggio' ? 0 : modeIndex;
    const result = getModeSpelling(rootNoteIndex, effectiveMode);
    return result;
  }, [rootNoteIndex, modeIndex, scaleType, pentatonicSubType, accidentalPreference]);

  const [activeNotePosition, setActiveNotePosition] = useState<{stringIndex: number, fret: number} | null>(null);
  const MAJOR_SCALE_OFFSETS = [0, 2, 4, 5, 7, 9, 11];
  
  const deterministicHint = useMemo(() => {
      if (scaleType === 'diatonic') {
          return MAJOR_SCALE_OFFSETS[modeIndex];
      }
      return 0; 
  }, [modeIndex, scaleType]);

  useEffect(() => {
    if (scaleType === 'arpeggio') {
        setSelectedChordIndex(0);
    }
  }, [scaleType]);

  const shapeData = useMemo(() => {
    if (scaleType === 'diatonic') {
        return generate3NPS(rootNoteIndex, modeIndex, deterministicHint);
    } else if (scaleType === 'arpeggio') {
        // [FEATURE] Fixed Anchor Logic for Arpeggios (5th String / A String)
        const currentChordIndex = selectedChordIndex !== null ? selectedChordIndex : 0;
        
        // 1. Define Base Anchors for C Major on 5th String (String Index 1)
        // I(C)=3, ii(D)=5, iii(E)=7, IV(F)=8, V(G)=10, vi(A)=12, vii(B)=14
        const C_MAJOR_ANCHORS = [3, 5, 7, 8, 10, 12, 14];
        const baseAnchor = C_MAJOR_ANCHORS[currentChordIndex];
        
        // 2. Calculate Offset & Final Anchor
        // Offset = Key Root (C=0, C#=1, etc.)
        let anchorFret = baseAnchor + rootNoteIndex;
        
        // 3. Wrap to valid fretboard range
        // Standard guitar neck usually goes up to 22 or 24.
        // We want to keep shapes accessible.
        while (anchorFret > 17) anchorFret -= 12; // Adjusted limit to ensure shape fits
        while (anchorFret < 3) anchorFret += 12;

        // 4. Determine Chord Quality & Shape
        // Qualities for Major Scale: I=Maj, ii=Min, iii=Min, IV=Maj, V=Maj, vi=Min, vii=Dim
        const qualities = ['major', 'minor', 'minor', 'major', 'major', 'minor', 'dim'];
        let quality = qualities[currentChordIndex];
        
        // Adjust for Tetrads
        if (harmonicFieldType === 'tetrad') {
            if (currentChordIndex === 0 || currentChordIndex === 3) quality = 'maj7'; // I, IV
            else if (currentChordIndex === 4) quality = 'dom7'; // V
            else if (currentChordIndex === 6) quality = 'm7b5'; // vii
            else quality = 'm7'; // ii, iii, vi
        }

        // Define "A Shape" Patterns (Relative to Anchor on 5th String)
        // Format: {s: stringIndex, f: fretDelta, d: degreeIndex(0=R,2=3rd,4=5th,6=7th)}
        // String Index: 1=A, 2=D, 3=G, 4=B, 5=E
        // Note: Playback Sequence is derived directly from this array order.
        const ARPEGGIO_SHAPES: Record<string, {s:number, f:number, d:number}[]> = {
            major:  [{s:1,f:0,d:0}, {s:2,f:-1,d:2}, {s:2,f:2,d:4}, {s:3,f:2,d:0}, {s:4,f:2,d:2}, {s:5,f:0,d:4}], // R, 3, 5, R, 3, 5
            minor:  [{s:1,f:0,d:0}, {s:2,f:-2,d:2}, {s:2,f:2,d:4}, {s:3,f:2,d:0}, {s:4,f:1,d:2}, {s:5,f:0,d:4}], // R, b3, 5, R, b3, 5
            dim:    [{s:1,f:0,d:0}, {s:2,f:-2,d:2}, {s:2,f:1,d:4}, {s:3,f:2,d:0}, {s:4,f:1,d:2}, {s:5,f:-1,d:4}], // R, b3, b5, R, b3, b5
            maj7:   [{s:1,f:0,d:0}, {s:2,f:-1,d:2}, {s:2,f:2,d:4}, {s:3,f:1,d:6}, {s:3,f:2,d:0}, {s:4,f:2,d:2}, {s:5,f:0,d:4}, {s:5,f:4,d:6}], // R, 3, 5, 7, R, 3, 5, 7
            m7:     [{s:1,f:0,d:0}, {s:2,f:-2,d:2}, {s:2,f:2,d:4}, {s:3,f:0,d:6}, {s:3,f:2,d:0}, {s:4,f:1,d:2}, {s:5,f:0,d:4}, {s:5,f:3,d:6}], // R, b3, 5, b7, R, b3, 5, b7
            dom7:   [{s:1,f:0,d:0}, {s:2,f:-1,d:2}, {s:2,f:2,d:4}, {s:3,f:0,d:6}, {s:3,f:2,d:0}, {s:4,f:2,d:2}, {s:5,f:0,d:4}, {s:5,f:3,d:6}], // R, 3, 5, b7, R, 3, 5, b7
            m7b5:   [{s:1,f:0,d:0}, {s:2,f:-2,d:2}, {s:2,f:1,d:4}, {s:3,f:0,d:6}, {s:3,f:2,d:0}, {s:4,f:1,d:2}, {s:5,f:-1,d:4}, {s:5,f:3,d:6}], // R, b3, b5, b7, R, b3, b5, b7
        };

        const shapeTemplate = ARPEGGIO_SHAPES[quality] || ARPEGGIO_SHAPES['major'];
        
        let finalNotes: any[] = [];
        let playbackNotes: number[] = [];
        
        shapeTemplate.forEach(item => {
            const fret = anchorFret + item.f;
            if (fret < 0 || fret > 24) return; // Basic bound check
            
            const midi = getFretMidi(item.s, fret);
            const pitch = midi % 12;
            
            // Calculate Interval relative to Key for naming (Ionian based)
            // item.d is relative to Chord Root (0, 2, 4, 6)
            // We need absolute index in Key Scale.
            const scaleDegreeIndex = (currentChordIndex + item.d) % 7;
            
            finalNotes.push({
                stringIndex: item.s,
                fret: fret,
                noteIndex: pitch,
                interval: scaleDegreeIndex,
                score: 100, // Fixed shape, high score
                isRoot: item.d === 0 // Mark roots
            });

            // For Playback, we want strict adherence to the template order
            // which is R, 3, 5, (7), R, 3, 5, (7)
            playbackNotes.push(midi);
        });

        // 5. Construct Playback Sequence
        // Use playbackNotes directly (follows template order)
        // User requested: "O player NÃO pode ordenar por corda/casa/MIDI"
        const playbackSequence = playbackNotes;

        return { notes: finalNotes, valid: true, playbackSequence };
    } else {
        const pentaNotes = getPentatonicScale(rootNoteIndex, 0, pentatonicSubType);
        const baseResult = generate2NPS(pentaNotes, rootNoteIndex, pentatonicPattern);
        
        if (!baseResult.valid) return baseResult;

        let finalNotes = baseResult.notes;

        // 1. Add Blue Notes (if enabled)
        if (showBlueNote) {
             const blueNoteIndex = getPentatonicBlueNote(rootNoteIndex, pentatonicSubType);
             // Find min/max fret of current shape to bound the search
             const validFrets = finalNotes.map(n => n.fret).filter(f => f > 0);
             if (validFrets.length > 0) {
                 const minFret = Math.min(...validFrets);
                 const maxFret = Math.max(...validFrets);
                 
                 const blueNotes: any[] = [];
                 [1, 2, 3, 4, 5].forEach(strIndex => {
                     for (let f = minFret; f <= maxFret; f++) {
                         const midi = getFretMidi(strIndex, f);
                         if (midi % 12 === blueNoteIndex) {
                             blueNotes.push({
                                 stringIndex: strIndex,
                                 fret: f,
                                 noteIndex: blueNoteIndex,
                                 interval: 99 // Special ID for Blue Note
                             });
                         }
                     }
                 });
                 finalNotes = [...finalNotes, ...blueNotes];
             }
        }

        // 2. Add Octave Repetition (if enabled)
        // Must be done AFTER blue notes so blue notes are also transposed
        if (showOctaveRepetition) {
             const octaveNotes = transposePositions(finalNotes, 12);
             const validOctaveNotes = octaveNotes.filter(n => n.fret <= 24);
             finalNotes = [...finalNotes, ...validOctaveNotes];
        }

        // 3. Deduplicate by position (string-fret)
        const seen = new Set<string>();
        finalNotes = finalNotes.filter(n => {
            const key = `${n.stringIndex}-${n.fret}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });

        // 4. Final Sort by Pitch (MIDI)
        // Critical for correct player sequence order
        finalNotes.sort((a, b) => {
            const midiA = getFretMidi(a.stringIndex, a.fret);
            const midiB = getFretMidi(b.stringIndex, b.fret);
            return midiA - midiB;
        });

        return { notes: finalNotes, valid: true };
    }
  }, [rootNoteIndex, modeIndex, deterministicHint, scaleType, pentatonicSubType, pentatonicPattern, showOctaveRepetition, showBlueNote, selectedChordIndex, harmonicFieldType]);

  const shapeNotes = shapeData.notes;

  const focusKey = useMemo(() => {
    const base =
      scaleType === 'diatonic'
        ? `D|${rootNoteIndex}|${modeIndex}`
        : scaleType === 'arpeggio'
        ? `A|${rootNoteIndex}|${selectedChordIndex}|${harmonicFieldType}`
        : `P|${rootNoteIndex}|${pentatonicSubType}|${pentatonicPattern}`;
    const extra = `|oct${showOctaveRepetition ? 1 : 0}|all${showAllNotes ? 1 : 0}|blue${showBlueNote ? 1 : 0}`;
    return base + extra;
  }, [scaleType, rootNoteIndex, modeIndex, pentatonicSubType, pentatonicPattern, showOctaveRepetition, showAllNotes, showBlueNote, selectedChordIndex, harmonicFieldType]);

  useEffect(() => {
    if (!shapeData.valid) return;
    if (shapeNotes.length === 0) return;
    if (isPlayerRunning) return;
    const frets = shapeNotes.map(n => n.fret).filter(f => f > 0);
    if (frets.length === 0) return;
    let minFret = Math.min(...frets);
    let maxFret = Math.max(...frets);

    fretboardRef.current?.focusShape(minFret, maxFret, 'shape-change');
  }, [focusKey, isPlayerRunning, shapeData.valid, shapeNotes, scaleType, rootNoteIndex, modeIndex]);

  const playerSequence = useMemo(() => {
    return shapeNotes.map(n => getFretMidi(n.stringIndex, n.fret));
  }, [shapeNotes]);

  const handleNoteTick = useCallback((index: number) => {
    if (!isMounted.current) return;
    if (index === -1) {
        setActiveNotePosition(null);
    } else {
        const note = shapeNotes[index];
        if (note) {
            setActiveNotePosition({ stringIndex: note.stringIndex, fret: note.fret });
        }
    }
  }, [shapeNotes]);

  useEffect(() => {
      setActiveNotePosition(null);
  }, [shapeNotes]);

  const handlePentatonicPatternChange = useCallback((nextPattern: number) => {
    const min = 1;
    const max = 5;
    const range = max - min + 1;
    const normalized = ((nextPattern - min) % range + range) % range + min;
    setPentatonicPattern(normalized);
  }, []);

  const handlePentatonicPatternReset = useCallback(() => {
    setPentatonicPattern(1);
  }, []);

  const handlePlayStateChange = useCallback(
    (isPlaying: boolean) => {
      setIsPlayerRunning(isPlaying);
      if (isPlaying) {
        const frets = shapeNotes.map(n => n.fret).filter(f => f > 0);
        if (frets.length === 0) return;
        const minFret = Math.min(...frets);
        const maxFret = Math.max(...frets);
        fretboardRef.current?.ensureShapeVisible(minFret, maxFret, 'play-fallback');
      }
    },
    [shapeNotes],
  );

  const handleApplyPentatonicSuggestion = useCallback((root: number, type: PentatonicType) => {
      setRootNoteIndex(root);
      setPentatonicSubType(type);
  }, []);

  // --- RENDER COMPONENT FRAGMENTS ---

  const renderHeader = (compact = false) => {
    // Mobile Portrait Layout (Stacked for cleanliness)
    if (isMobile && !isLandscape) {
        return (
            <View style={[styles.header, { paddingHorizontal: 0, paddingBottom: 0, paddingTop: 8 }]}>
                {/* Row 1: Title & Subtitle */}
                <View style={{ marginBottom: 6, paddingHorizontal: 12 }}>
                    <Text style={{ fontSize: 20, fontWeight: '700', color: theme.text, lineHeight: 24 }}>
                        {scaleType === 'diatonic' ? 'Modos Gregos' : 'Pentatônicas'}
                    </Text>
                    <Text style={{ fontSize: 13, color: theme.textSecondary, fontWeight: '500', marginTop: 0 }}>
                        {`Tom: ${spelling.rootName}`}
                        {scaleType === 'diatonic' && ` • ${MODES[modeIndex].name}`}
                        {scaleType === 'pentatonic' && (pentatonicSubType === 'major' ? ' • Maior' : ' • Menor')}
                    </Text>
                </View>

                {/* Row 2: Controls (Switch + Icons) - Compact Row requested */}
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 12, marginBottom: 4 }}>
                    
                    {/* Left: Notas Switch */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: theme.card, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, borderColor: theme.border }}>
                        <Text style={{ fontSize: 12, color: theme.textSecondary, fontWeight: '600' }}>Notas</Text>
                        <Switch 
                            value={showAllNotes}
                            onValueChange={setShowAllNotes}
                            trackColor={{ false: theme.border, true: theme.primary }}
                            thumbColor={"#fff"}
                            style={{ transform: [{ scaleX: 0.8 }, { scaleY: 0.8 }] }}
                        />
                    </View>

                    {/* Right: Icons */}
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                        <TouchableOpacity onPress={toggleFullscreen} style={[styles.themeToggleBtn, { width: 38, height: 38, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.card, padding: 0 }]}>
                            <Ionicons name={(isWeb ? isWebFullscreen : isLandscape) ? "contract" : "scan"} size={20} color={theme.text} />
                        </TouchableOpacity>
                        <TouchableOpacity onPress={onNavigateToTuner} style={[styles.themeToggleBtn, { width: 38, height: 38, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.card, padding: 0 }]}>
                            <Ionicons name="musical-note" size={20} color={theme.text} />
                        </TouchableOpacity>
                        <TouchableOpacity onPress={toggleMode} style={[styles.themeToggleBtn, { width: 38, height: 38, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.card, padding: 0 }]}>
                            <Ionicons name={mode === 'dark' ? 'moon' : 'sunny'} size={20} color={theme.text} />
                        </TouchableOpacity>
                    </View>
                </View>
            </View>
        );
    }

    return (
    <View style={[styles.header, compact && styles.headerCompact]}>
      <View style={styles.headerTopRow}>
        <View style={{ flex: 1 }}>
            <Text style={[styles.headerTitle, compact && { fontSize: 20 }]}>
                {scaleType === 'diatonic' ? 'Modos Gregos' : 'Pentatônicas'}
            </Text>
            <Text style={styles.headerSubtitle}>
                {`Tom: ${spelling.rootName}`}
                {scaleType === 'diatonic' && ` • ${MODES[modeIndex].name}`}
                {scaleType === 'pentatonic' && (pentatonicSubType === 'major' ? ' • Maior' : ' • Menor')}
            </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
             <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginRight: 8 }}>
                <Text style={{ fontSize: 12, color: theme.textSecondary, fontWeight: '500' }}>Mostrar Notas</Text>
                <Switch 
                    value={showAllNotes}
                    onValueChange={setShowAllNotes}
                    trackColor={{ false: theme.border, true: theme.buttonBg }}
                    thumbColor={"#f4f3f4"}
                    style={{ transform: [{ scaleX: 0.8 }, { scaleY: 0.8 }] }}
                />
             </View>
          <TouchableOpacity onPress={toggleFullscreen} style={styles.themeToggleBtn}>
              <Ionicons name={(isWeb ? isWebFullscreen : isLandscape) ? "contract" : "scan"} size={24} color={theme.text} />
          </TouchableOpacity>
          <TouchableOpacity onPress={onNavigateToTuner} style={styles.themeToggleBtn}>
              <Ionicons name="musical-note" size={24} color={theme.text} />
          </TouchableOpacity>
          <TouchableOpacity onPress={toggleMode} style={styles.themeToggleBtn}>
              <Ionicons name={mode === 'dark' ? 'moon' : 'sunny'} size={24} color={theme.text} />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
  };

  const renderScaleTypeSelector = (compact = false, styleOverride = {}) => {
    // Mobile Portrait Grid Layout for Scale Type
    if (isMobile && !isLandscape) {
        return (
            <View style={[styles.sectionContainer, { marginBottom: 12 }, styleOverride]}>
                <Text style={[styles.sectionTitle, { marginBottom: 6, fontSize: 13 }]}>Tipo de Escala</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TouchableOpacity 
                        style={[
                            styles.chip, 
                            { 
                                flex: 1, 
                                height: 44, 
                                justifyContent: 'center', 
                                alignItems: 'center', 
                                marginBottom: 0,
                                borderRadius: 8
                            }, 
                            scaleType === 'diatonic' && styles.chipActive
                        ]}
                        onPress={() => setScaleType('diatonic')}
                    >
                        <Text style={[
                            styles.chipText, 
                            { fontSize: 14, fontWeight: '500' }, 
                            scaleType === 'diatonic' && { color: '#fff', fontWeight: 'bold' }
                        ]}>
                            Diatônica
                        </Text>
                    </TouchableOpacity>
                    <TouchableOpacity 
                        style={[
                            styles.chip, 
                            { 
                                flex: 1, 
                                height: 44, 
                                justifyContent: 'center', 
                                alignItems: 'center', 
                                marginBottom: 0,
                                borderRadius: 8
                            }, 
                            scaleType === 'pentatonic' && styles.chipActive
                        ]}
                        onPress={() => setScaleType('pentatonic')}
                    >
                        <Text style={[
                            styles.chipText, 
                            { fontSize: 14, fontWeight: '500' }, 
                            scaleType === 'pentatonic' && { color: '#fff', fontWeight: 'bold' }
                        ]}>
                            Pentatônica
                        </Text>
                    </TouchableOpacity>
                    <TouchableOpacity 
                        style={[
                            styles.chip, 
                            { 
                                flex: 1, 
                                height: 44, 
                                justifyContent: 'center', 
                                alignItems: 'center', 
                                marginBottom: 0,
                                borderRadius: 8
                            }, 
                            scaleType === 'arpeggio' && styles.chipActive
                        ]}
                        onPress={() => setScaleType('arpeggio')}
                    >
                        <Text style={[
                            styles.chipText, 
                            { fontSize: 14, fontWeight: '500' }, 
                            scaleType === 'arpeggio' && { color: '#fff', fontWeight: 'bold' }
                        ]}>
                            Arpejos
                        </Text>
                    </TouchableOpacity>
                </View>
            </View>
        );
    }

    // Default Layout (Web / Landscape)
    return (
      <View style={[styles.sectionContainer, compact && { marginBottom: 8 }, styleOverride]}>
        <Text style={[styles.sectionTitle, compact && { marginBottom: 4, fontSize: 13 }]}>Tipo de Escala</Text>
        <View style={[styles.wrapContainer, compact && { gap: 6 }]}>
            <TouchableOpacity 
                style={[styles.chip, compact && { paddingVertical: 4, height: 32, paddingHorizontal: 8 }, scaleType === 'diatonic' && styles.chipActive]}
                onPress={() => setScaleType('diatonic')}
            >
                <Text style={[styles.chipText, compact && { fontSize: 12 }, scaleType === 'diatonic' && styles.chipTextActive]}>Diatônica</Text>
            </TouchableOpacity>
            <TouchableOpacity 
                style={[styles.chip, compact && { paddingVertical: 4, height: 32, paddingHorizontal: 8 }, scaleType === 'pentatonic' && styles.chipActive]}
                onPress={() => setScaleType('pentatonic')}
            >
                <Text style={[styles.chipText, compact && { fontSize: 12 }, scaleType === 'pentatonic' && styles.chipTextActive]}>Pentatônica</Text>
            </TouchableOpacity>
            <TouchableOpacity 
                style={[styles.chip, compact && { paddingVertical: 4, height: 32, paddingHorizontal: 8 }, scaleType === 'arpeggio' && styles.chipActive]}
                onPress={() => setScaleType('arpeggio')}
            >
                <Text style={[styles.chipText, compact && { fontSize: 12 }, scaleType === 'arpeggio' && styles.chipTextActive]}>Arpejos</Text>
            </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderPentatonicSection = (compact = false) => (
      <View style={[styles.sectionContainer, compact && { marginBottom: 8 }]}>
        <TabControl 
            tabs={[
                { key: 'simple', label: 'Simples' },
                { key: 'harmony', label: 'Harmonia' }
            ]}
            activeTab={pentatonicTab}
            onTabChange={(key) => setPentatonicTab(key as 'simple' | 'harmony')}
            theme={theme}
        >
            {pentatonicTab === 'simple' ? (
                <PentatonicSimpleMode 
                    rootIndex={rootNoteIndex}
                    onChangeRoot={setRootNoteIndex}
                    subType={pentatonicSubType}
                    onChangeSubType={setPentatonicSubType}
                    pattern={pentatonicPattern}
                    onChangePattern={handlePentatonicPatternChange}
                    showBlueNote={showBlueNote}
                    onToggleBlueNote={setShowBlueNote}
                    compact={compact}
                />
            ) : (
                <PentatonicHarmonyMode 
                    onApplySuggestion={handleApplyPentatonicSuggestion}
                />
            )}
        </TabControl>
      </View>
  );

  const renderRootSelector = (compact = false, showTitle = true) => {
      // On Web, we want to see all notes at once (wrap).
      if (isWeb) {
          return (
            <View style={[styles.sectionContainer, compact && { marginBottom: 8 }]}>
                {showTitle && <Text style={[styles.sectionTitle, { opacity: 0, height: 0, marginBottom: 0 }]}>Tom</Text>} 
                <View style={[styles.wrapContainer, compact && { gap: 6 }, { marginTop: 29 }]}>
                    {NOTES.map((note, idx) => (
                        <TouchableOpacity 
                            key={note}
                            style={[styles.chip, compact && { paddingVertical: 6, paddingHorizontal: 8, minWidth: 32 }, rootNoteIndex === idx && styles.chipActive]}
                            onPress={() => setRootNoteIndex(idx)}
                        >
                            <Text style={[styles.chipText, compact && { fontSize: 12 }, rootNoteIndex === idx && styles.chipTextActive]}>
                                {note}
                            </Text>
                        </TouchableOpacity>
                    ))}
                </View>
            </View>
          );
      }

      // Android/Mobile Portrait - Grid Layout (6x2) - Optimized Compact
      if (!isLandscape) {
          return (
            <View style={[styles.sectionContainer, { marginBottom: 0, paddingHorizontal: 4 }]}>
                {/* Title Removed to save space as requested implies compact panel */}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 }}>
                    {NOTES.map((note, idx) => (
                        <TouchableOpacity 
                            key={note}
                            style={[
                                { 
                                    width: '15%', // Fits 6 items with gap: 6 on most screens
                                    height: 44, 
                                    justifyContent: 'center', 
                                    alignItems: 'center', 
                                    borderRadius: 8, 
                                    backgroundColor: theme.chipBg,
                                    paddingVertical: 0,
                                    paddingHorizontal: 0
                                },
                                rootNoteIndex === idx && { backgroundColor: theme.primary }
                            ]}
                            onPress={() => setRootNoteIndex(idx)}
                        >
                            <Text style={[
                                { 
                                    fontSize: 15, 
                                    fontWeight: '500', 
                                    color: theme.text, 
                                    textAlign: 'center', 
                                    textAlignVertical: 'center',
                                    includeFontPadding: false, // Critical for Android vertical centering
                                    lineHeight: 18
                                }, 
                                rootNoteIndex === idx && { color: '#fff', fontWeight: 'bold' }
                            ]}>
                                {note}
                            </Text>
                        </TouchableOpacity>
                    ))}
                </View>
            </View>
          );
      }

      // Fallback (Mobile Landscape if not handled by main layout, or other cases)
      return (
      <View style={[styles.sectionContainer, compact && { marginBottom: 8 }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 4 }}>
            <View style={{ flexDirection: 'row', gap: compact ? 6 : 8 }}>
            {NOTES.map((note, idx) => (
                <TouchableOpacity 
                key={note}
                style={[styles.chip, compact && { paddingVertical: 6, paddingHorizontal: 8, minWidth: 32 }, rootNoteIndex === idx && styles.chipActive]}
                onPress={() => setRootNoteIndex(idx)}
                >
                <Text style={[styles.chipText, compact && { fontSize: 12 }, rootNoteIndex === idx && styles.chipTextActive]}>
                    {note}
                </Text>
                </TouchableOpacity>
            ))}
            </View>
        </ScrollView>
      </View>
    );
  };

  const renderModeSelector = (compact = false, styleOverride = {}) => (
      <View style={[styles.sectionContainer, compact && { marginBottom: 8 }, !compact && { alignItems: 'flex-end' }, styleOverride]}>
        <View style={!compact ? { alignItems: 'flex-start' } : { width: '100%' }}>
          <Text style={[styles.sectionTitle, compact && { marginBottom: 4, fontSize: 13 }]}>Modo Grego</Text>
          <View style={compact ? { flexDirection: 'row', flexWrap: 'wrap', gap: 4 } : styles.wrapContainer}>
            {MODES.map((m, idx) => (
              <TouchableOpacity 
                key={m.name}
                style={[
                    compact 
                        ? { flexGrow: 1, paddingVertical: 6, paddingHorizontal: 8, borderRadius: 6, backgroundColor: theme.chipBg, alignItems: 'center', minWidth: '30%' }
                        : styles.chip,
                    !compact && modeIndex === idx && styles.chipActive,
                    compact && modeIndex === idx && { backgroundColor: theme.primary }
                ]}
                onPress={() => setModeIndex(idx)}
              >
                <Text style={[
                    compact 
                        ? { fontSize: 12, color: theme.text } 
                        : styles.chipText,
                    compact && modeIndex === idx && { color: '#fff', fontWeight: 'bold' },
                    !compact && modeIndex === idx && styles.chipTextActive
                ]}>
                  {m.name}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </View>
  );

  const renderDiatonicOptions = (compact = false) => (
      <View style={[styles.sectionContainer, compact && { marginBottom: 8 }]}>
        <View style={[styles.toggleRow, compact && { marginBottom: 4 }]}>
          <Text style={[styles.toggleLabel, compact && { fontSize: 13 }]}>Mostrar Notas</Text>
          <Switch 
            value={showAllNotes}
            onValueChange={setShowAllNotes}
            trackColor={{ false: theme.border, true: theme.buttonBg }}
            thumbColor={"#f4f3f4"}
            style={compact ? { transform: [{ scaleX: 0.8 }, { scaleY: 0.8 }] } : undefined}
          />
        </View>
      </View>
  );

  const renderHarmonicField = (compact = false, wrap = false, titleOverride?: string) => {
    if (scaleType !== 'diatonic' && scaleType !== 'arpeggio') return null;

    // Safety check
    if (!harmonicField || harmonicField.length === 0) {
        return (
             <View style={[styles.sectionContainer, compact && { marginBottom: 8 }]}>
                <Text style={[styles.sectionTitle, compact && { marginBottom: 4, fontSize: 13 }]}>{titleOverride || 'Campo Harmônico'}</Text>
                <Text style={{ color: theme.textSecondary, fontSize: 12, fontStyle: 'italic' }}>
                    Carregando ou indisponível para esta escala.
                </Text>
             </View>
        );
    }

    const selectedChord = harmonicField[(selectedChordIndex !== null ? selectedChordIndex : 0)];

    const renderChordItem = (chord: any, idx: number) => {
        const isSelected = (selectedChordIndex !== null ? selectedChordIndex : 0) === idx;
        return (
            <TouchableOpacity
                key={`${chord.degreeIndex}-${chord.chordName}`}
                style={[
                    styles.chip, 
                    { minWidth: 40, paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row', gap: 6, alignItems: 'center' },
                    wrap && { flexGrow: 1, flexBasis: '45%' },
                    isSelected && styles.chipActive
                ]}
                onPress={async () => {
                    const willSelect = true; // Always select in Arpeggio mode or if different
                    if (scaleType === 'arpeggio' || selectedChordIndex !== idx) {
                        setSelectedChordIndex(idx);
                    } else {
                        // Toggle off only in Diatonic mode (optional behavior, keeping simple)
                        setSelectedChordIndex(null); 
                        return; // Don't play if deselecting
                    }
                    
                    if (willSelect) {
                        // Scroll to bottom to show details
                        setTimeout(() => {
                            if (!isWeb && isLandscape) {
                                landscapeScrollRef.current?.scrollToEnd({ animated: true });
                            } else if (!isLandscape) {
                                portraitScrollRef.current?.scrollToEnd({ animated: true });
                            }
                        }, 100);
                    }

                    const midis = getChordMidiNotes(chord.notes, chord.notes[0]);
                    if (midis.length > 0) {
                        await audioEngine.init();
                        await audioEngine.preloadNotes(midis);
                        audioEngine.playChord(midis, 127, 20);
                    }
                }}
            >
                <Text style={[styles.chipText, { fontSize: 14, opacity: 0.8 }, isSelected && styles.chipTextActive]}>{chord.romanNumeral}</Text>
                <Text style={[styles.chipText, { fontSize: 14, opacity: 0.6 }, isSelected && styles.chipTextActive]}>-</Text>
                <Text style={[styles.chipText, { fontSize: 15, fontWeight: 'bold' }, isSelected && styles.chipTextActive]}>{chord.chordName}</Text>
            </TouchableOpacity>
        );
    };

    return (
      <View style={[styles.sectionContainer, compact && { marginBottom: 8 }]}>
        <Text style={[styles.sectionTitle, compact && { marginBottom: 4, fontSize: 13 }]}>{titleOverride || 'Campo Harmônico'}</Text>
        
        {/* Toggle Triad/Tetrad */}
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
            <TouchableOpacity 
                style={[styles.chip, harmonicFieldType === 'triad' && styles.chipActive, { flex: 1, paddingHorizontal: 4 }]}
                onPress={() => setHarmonicFieldType('triad')}
            >
                <Text style={[styles.chipText, harmonicFieldType === 'triad' && styles.chipTextActive, { fontSize: 14, textAlign: 'center' }]}>Tríades (3)</Text>
            </TouchableOpacity>
            <TouchableOpacity 
                style={[styles.chip, harmonicFieldType === 'tetrad' && styles.chipActive, { flex: 1, paddingHorizontal: 4 }]}
                onPress={() => setHarmonicFieldType('tetrad')}
            >
                <Text style={[styles.chipText, harmonicFieldType === 'tetrad' && styles.chipTextActive, { fontSize: 14, textAlign: 'center' }]}>Tétrades (4)</Text>
            </TouchableOpacity>
        </View>

        {/* Chord List */}
        <View style={{ marginBottom: 12 }}>
            {wrap ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {harmonicField.map(renderChordItem)}
                </View>
            ) : (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 16 }}>
                    {harmonicField.map(renderChordItem)}
                </ScrollView>
            )}
        </View>

        {/* Selected Chord Detail */}
        {selectedChord && (
            <View style={{ 
                backgroundColor: theme.surface, 
                borderRadius: 12, 
                padding: 12, 
                borderWidth: 1, 
                borderColor: theme.border 
            }}>
                <Text style={{ fontSize: 16, fontWeight: 'bold', color: theme.text, marginBottom: 4 }}>
                    {selectedChord.romanNumeral} – {selectedChord.chordName}
                </Text>
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                    {selectedChord.notes.map((note, i) => (
                        <View key={i} style={{ 
                            backgroundColor: theme.chipBg, 
                            paddingHorizontal: 8, 
                            paddingVertical: 4, 
                            borderRadius: 6 
                        }}>
                            <Text style={{ fontSize: 14, color: theme.text }}>{note}</Text>
                        </View>
                    ))}
                </View>
            </View>
        )}
      </View>
    );
  };

  const renderPlayer = (compact = false) => (
    <ScalePlayer 
      sequence={playerSequence} 
      onTick={handleNoteTick} 
      onPlayStateChange={handlePlayStateChange}
      compact={compact}
      forcedMode={scaleType === 'arpeggio' ? 'up' : undefined}
    />
  );

  // Dedicated memo for Harmonic Field base data (Always Ionian / Parent Key)
  const harmonicFieldData = useMemo(() => {
      if (scaleType !== 'diatonic' && scaleType !== 'arpeggio') return null;
      
      // Force Mode 0 (Ionian) for Harmonic Field context
      // This ensures the Harmonic Field always shows the Parent Key chords (I, ii, iii...)
      // regardless of the currently viewed mode (Dorian, Phrygian, etc.)
      const baseSpelling = getModeSpelling(rootNoteIndex, 0);
      
      const parentPitches = [0, 2, 4, 5, 7, 9, 11].map(i => (rootNoteIndex + i) % 12);
      
      return {
          notes: baseSpelling.scale,
          pitches: parentPitches
      };
  }, [rootNoteIndex, scaleType]);

  const scaleDisplayData = useMemo(() => {
    let notes: string[] = [];
    let pitches: number[] = [];
    let blueNoteIndex = -1;

    if (scaleType === 'diatonic') {
       notes = spelling.scale;
       // Reconstruct Diatonic Pitches
       const parentPitches = [0, 2, 4, 5, 7, 9, 11].map(i => (rootNoteIndex + i) % 12);
       const effectiveMode = modeIndex % 7;
       pitches = [
           ...parentPitches.slice(effectiveMode),
           ...parentPitches.slice(0, effectiveMode)
       ];
    } else if (scaleType === 'arpeggio') {
       // Arpeggio: Show notes of the selected chord
       // spelling is already forced to Ionian (Mode 0) by previous useMemo fix
       
       const currentChordIndex = selectedChordIndex ?? 0;
       const parentPitches = [0, 2, 4, 5, 7, 9, 11].map(i => (rootNoteIndex + i) % 12);
       const degreeIndices = harmonicFieldType === 'triad' ? [0, 2, 4] : [0, 2, 4, 6];
       
       const indices = degreeIndices.map(offset => (currentChordIndex + offset) % 7);
       
       pitches = indices.map(idx => parentPitches[idx]);
       notes = indices.map(idx => spelling.scale[idx]);
    } else {
       // Pentatonic
       notes = [...spelling.scale];
       const intervals = pentatonicSubType === 'major' 
        ? [0, 2, 4, 7, 9]
        : [0, 3, 5, 7, 10];
       pitches = intervals.map(i => (rootNoteIndex + i) % 12);

       if (showBlueNote) {
           const blueNotePitch = getPentatonicBlueNote(rootNoteIndex, pentatonicSubType);
           const blueNoteName = getChromaticName(blueNotePitch, spelling.preference);
           
           // Insert
           // Major: 0, 2, (Blue=3), 4, 7, 9 -> Index 2
           // Minor: 0, 3, 5, (Blue=6), 7, 10 -> Index 3
           const insertIndex = pentatonicSubType === 'major' ? 2 : 3;
           
           notes.splice(insertIndex, 0, blueNoteName);
           pitches.splice(insertIndex, 0, blueNotePitch);
           blueNoteIndex = insertIndex;
       }
    }
    return { notes, pitches, blueNoteIndex };
  }, [scaleType, spelling, rootNoteIndex, modeIndex, pentatonicSubType, showBlueNote, selectedChordIndex, harmonicFieldType]);

  // Harmonic Field Logic
  const harmonicField = useMemo(() => {
    if ((scaleType !== 'diatonic' && scaleType !== 'arpeggio') || !harmonicFieldData) return [];
    return getHarmonicField(harmonicFieldData.notes, harmonicFieldData.pitches, harmonicFieldType);
  }, [scaleType, harmonicFieldData, harmonicFieldType]);

  // Reset selected chord on scale change (Tonality change only)
  useEffect(() => {
    setSelectedChordIndex(null);
  }, [rootNoteIndex, scaleType]);

  const activeScaleIndex = useMemo(() => {
    if (!activeNotePosition) return -1;
    const midi = getFretMidi(activeNotePosition.stringIndex, activeNotePosition.fret);
    const pitchClass = midi % 12;
    return scaleDisplayData.pitches.indexOf(pitchClass);
  }, [activeNotePosition, scaleDisplayData]);

  const renderFretboard = (style?: any) => {
    // [FEATURE] Beginner Friendly View for C Ionian
    const isBeginnerCIonian = scaleType === 'diatonic' && rootNoteIndex === 0 && modeIndex === 0;

    return (
    <View style={[styles.fretboardCard, isLandscape && styles.fretboardCardLandscape, style]}>
      <View style={styles.fretboardHeaderRow}>
        <Text style={styles.fretboardHeaderText}>Braço (Fretboard)</Text>
      </View>
      
      {scaleDisplayData.notes.length > 0 && !isMobileLandscape && (
        <View style={styles.scaleNoteHeader}>
          {scaleDisplayData.notes.map((note, index) => {
             const isActive = index === activeScaleIndex;
             const isBlueNote = index === scaleDisplayData.blueNoteIndex;
             return (
                <View key={index} style={[
                    styles.squareNoteBadge, 
                    index === 0 && styles.rootNoteBadge,
                    isBlueNote && styles.blueNoteBadge,
                    isActive && styles.activeNoteBadge
                ]}>
                  <Text style={[
                      styles.noteBadgeText, 
                      index === 0 && styles.rootNoteBadgeText,
                      isBlueNote && styles.blueNoteBadgeText,
                      isActive && styles.activeNoteBadgeText
                  ]}>{note}</Text>
                </View>
             );
          })}
        </View>
      )}

      <View style={styles.fretboardContainer}>
        <FretboardGrid 
          ref={fretboardRef}
          shapeNotes={shapeNotes} 
          showAllNotes={showAllNotes}
          rootNoteIndex={rootNoteIndex}
          activeNotePosition={activeNotePosition}
          isPlaying={isPlayerRunning}
          noteNamePreference={spelling.preference}
          spelledScaleNames={spelling.scale}
          forceFit={isMobileLandscape || isBeginnerCIonian}
          overrideRange={isBeginnerCIonian ? { min: 1, max: 10 } : undefined}
        />
        {!shapeData.valid && (
          <Text style={styles.errorText}>Shape não cabe no braço!</Text>
        )}
      </View>
    </View>
  );
  };

  // --- MAIN LAYOUTS ---

  // 1. WEB & MOBILE LANDSCAPE LAYOUT
  // Unified layout logic: Header -> Fretboard -> Controls (stacked or side-by-side depending on width)
  // Modified: Use this layout for ALL Web clients (including Mobile Web) or Landscape Native.
  // We force Mobile Web to rotate if in portrait.
  if (isWeb || isLandscape) {
    // Web Mobile Rotation & Scaling Logic
    const isWebPortrait = isWeb && height > width;
    const isMobileWeb = isWeb && (isWebPortrait || width < 1000);
    
    // Native Landscape: Do NOT use transform scale as it breaks layout/scrolling on Android.
    // Instead, we use a fluid layout that fits the screen width naturally.
    const isNativeLandscape = !isWeb && isLandscape;
    
    // Only scale on Mobile Web to simulate desktop
    const shouldScale = isMobileWeb;

    // --- ANDROID NATIVE LANDSCAPE LAYOUT (OPTIMIZED & IMMERSIVE) ---
    if (isNativeLandscape) {
        return (
            <SafeAreaView style={[styles.safeArea, { backgroundColor: '#000' }]}>
                <StatusBar hidden={true} />
                <View style={{ flex: 1, flexDirection: 'row', backgroundColor: theme.background }}>
                    
                    {/* LEFT PANEL: Performance (Immersive) */}
                    <View style={{ flex: 3, padding: 4, paddingRight: 0, gap: 4, display: 'flex', flexDirection: 'column' }}>
                        
                        {/* Ultra Compact Header (Overlay-like) */}
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 8, height: 32 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                                <Text style={{ fontSize: 16, fontWeight: '700', color: theme.primary }}>
                                    {spelling.rootName}
                                </Text>
                                <Text style={{ fontSize: 14, fontWeight: '500', color: theme.textSecondary }}>
                                    {scaleType === 'diatonic' ? MODES[modeIndex].name : (pentatonicSubType === 'major' ? 'Pent. Maior' : 'Pent. Menor')}
                                </Text>
                            </View>
                            <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
                                <TouchableOpacity 
                                    onPress={() => setShowAllNotes(!showAllNotes)}
                                    style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                                >
                                    <Text style={{ fontSize: 12, fontWeight: '600', color: showAllNotes ? theme.primary : theme.textSecondary }}>
                                        {showAllNotes ? 'Notas ON' : 'Notas OFF'}
                                    </Text>
                                    <Ionicons name={showAllNotes ? 'eye' : 'eye-off'} size={18} color={showAllNotes ? theme.primary : theme.textSecondary} />
                                </TouchableOpacity>

                                <TouchableOpacity onPress={toggleMode}>
                                    <Ionicons name={mode === 'dark' ? 'moon' : 'sunny'} size={18} color={theme.textSecondary} />
                                </TouchableOpacity>
                                <TouchableOpacity onPress={toggleFullscreen}>
                                    <Ionicons name="contract" size={18} color={theme.textSecondary} />
                                </TouchableOpacity>
                            </View>
                        </View>

                        {/* Main Fretboard - Maximized */}
                        <View style={{ flex: 1, borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface }}>
                            {renderFretboard({ flex: 1, borderWidth: 0 })}
                        </View>

                        {/* Player Controls - Minimalist */}
                        <View style={{ marginBottom: 2 }}>
                             {renderPlayer(true)}
                        </View>
                    </View>

                    {/* RIGHT PANEL: Controls (Side Bar Style) */}
                    <View style={{ flex: 2, maxWidth: 320, borderLeftWidth: 1, borderLeftColor: theme.border, backgroundColor: theme.surfaceVariant }}>
                        <ScrollView 
                            ref={landscapeScrollRef}
                            contentContainerStyle={{ padding: 8, gap: 12, paddingBottom: 20 }}
                            showsVerticalScrollIndicator={true}
                        >
                            {/* Scale Type - Segmented */}
                            <View style={{ flexDirection: 'row', backgroundColor: theme.chipBg, borderRadius: 8, padding: 2 }}>
                                <TouchableOpacity 
                                    style={{ flex: 1, paddingVertical: 6, alignItems: 'center', borderRadius: 6, backgroundColor: scaleType === 'diatonic' ? theme.surface : 'transparent', shadowOpacity: scaleType === 'diatonic' ? 0.1 : 0 }}
                                    onPress={() => setScaleType('diatonic')}
                                >
                                    <Text style={{ fontSize: 12, fontWeight: scaleType === 'diatonic' ? '700' : '400', color: theme.text }}>Diatônica</Text>
                                </TouchableOpacity>
                                <TouchableOpacity 
                                    style={{ flex: 1, paddingVertical: 6, alignItems: 'center', borderRadius: 6, backgroundColor: scaleType === 'pentatonic' ? theme.surface : 'transparent', shadowOpacity: scaleType === 'pentatonic' ? 0.1 : 0 }}
                                    onPress={() => setScaleType('pentatonic')}
                                >
                                    <Text style={{ fontSize: 12, fontWeight: scaleType === 'pentatonic' ? '700' : '400', color: theme.text }}>Pentatônica</Text>
                                </TouchableOpacity>
                            </View>

                            {/* Root Selector (Tom) - Grid 6x2 */}
                            <View>
                                <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textSecondary, marginBottom: 4, textTransform: 'uppercase' }}>Tom</Text>
                                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
                                    {NOTES.map((note, idx) => (
                                        <TouchableOpacity 
                                            key={note}
                                            style={[
                                                { width: '15%', aspectRatio: 1.3, justifyContent: 'center', alignItems: 'center', borderRadius: 4, backgroundColor: theme.chipBg },
                                                rootNoteIndex === idx && { backgroundColor: theme.primary }
                                            ]}
                                            onPress={() => setRootNoteIndex(idx)}
                                        >
                                            <Text style={[{ fontSize: 12, fontWeight: '500', color: theme.text }, rootNoteIndex === idx && { color: '#fff' }]}>{note}</Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>
                            </View>

                            {/* Mode / Pentatonic / Arpeggio Settings */}
                            {scaleType === 'diatonic' ? (
                                <>
                                    {/* Modes - Grid */}
                                    <View>
                                        <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textSecondary, marginBottom: 4, textTransform: 'uppercase' }}>Modo</Text>
                                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
                                            {MODES.map((m, idx) => (
                                                <TouchableOpacity
                                                    key={m.name}
                                                    style={[
                                                        { flexGrow: 1, paddingVertical: 6, paddingHorizontal: 8, borderRadius: 6, backgroundColor: theme.chipBg, alignItems: 'center', minWidth: '30%' },
                                                        modeIndex === idx && { backgroundColor: theme.primary }
                                                    ]}
                                                    onPress={() => setModeIndex(idx)}
                                                >
                                                    <Text style={[{ fontSize: 12, color: theme.text }, modeIndex === idx && { color: '#fff', fontWeight: 'bold' }]}>{m.name}</Text>
                                                </TouchableOpacity>
                                            ))}
                                        </View>
                                    </View>
                                    
                                    <View style={{ height: 1, backgroundColor: theme.border, opacity: 0.5 }} />
                                    
                                    {/* Harmonic Field - Compact List */}
                                    {renderHarmonicField(true, true)}
                                </>
                            ) : scaleType === 'pentatonic' ? (
                                renderPentatonicSection(true)
                            ) : (
                                /* Arpeggios */
                                renderHarmonicField(true, true, 'Arpejos')
                            )}
                            
                            {/* Extra Toggles - Removed as it moved to header */}
                            {/* 
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: theme.card, padding: 8, borderRadius: 8 }}>
                                <Text style={{ fontSize: 12, color: theme.text }}>Mostrar Todas as Notas</Text>
                                <Switch 
                                    value={showAllNotes}
                                    onValueChange={setShowAllNotes}
                                    trackColor={{ false: theme.border, true: theme.buttonBg }}
                                    thumbColor={"#f4f3f4"}
                                    style={{ transform: [{ scaleX: 0.7 }, { scaleY: 0.7 }] }}
                                />
                            </View>
                             */}
                        </ScrollView>
                    </View>
                </View>
            </SafeAreaView>
        );
    }

    const desktopTargetWidth = 1200;
    
    // If we are rotating (Portrait -> Landscape simulation), we use height as width
    const effectiveWidth = isWebPortrait ? height : width;
    
    // Scale reduced by 20% (0.8 factor) as requested to fit better vertically on mobile
    const scale = shouldScale ? Math.min(effectiveWidth / desktopTargetWidth, 1) * 0.8 : 1;
    
    const rotateStyle = isWebPortrait ? {
        position: 'absolute', 
        width: height, 
        height: width,
        top: (height - width) / 2, 
        left: (width - height) / 2,
        transform: [{ rotate: '90deg' }]
    } : { flex: 1 };

    // Determine if we need compact mode based on height
    const isCompactHeight = height < 500;

    return (
        <SafeAreaView style={styles.safeArea}>
            <StatusBar barStyle={mode === 'dark' ? "light-content" : "dark-content"} backgroundColor={theme.background} />
            <View style={rotateStyle as any}>
                <ScrollView contentContainerStyle={[styles.webScrollContent, shouldScale && { alignItems: 'center' }]}>
                    <View style={[
                        styles.webRootContainer, 
                        // For Native Landscape, we want 100% width to fill screen naturally without scaling artifacts
                        isNativeLandscape ? { width: '100%', maxWidth: '100%' } : {},
                        shouldScale ? { 
                            width: desktopTargetWidth, 
                            transform: [{ scale }], 
                            ...(isWeb ? { transformOrigin: 'top center' } : {}) 
                        } as any : {}
                    ]}>
                        {/* Header */}
                            {renderHeader()}

                            {/* Top Controls Row */}
                            <View style={{ 
                                flexDirection: 'row', 
                                justifyContent: 'center', 
                                alignItems: 'center', 
                                width: '95%', 
                                maxWidth: 1100, 
                                alignSelf: 'center', 
                                marginBottom: isCompactHeight ? 0 : 5,
                                gap: isCompactHeight ? 16 : 32 
                            }}>
                                <View>
                                    {renderScaleTypeSelector(isCompactHeight, { marginBottom: 0 })}
                                </View>
                                <View>
                                    {renderRootSelector(isCompactHeight)}
                                </View>
                            </View>

                            {/* Middle Row: Fretboard (Left) + Player (Right) */}
                            <View style={{ 
                                flexDirection: 'row', 
                                justifyContent: 'space-between', 
                                alignItems: 'stretch', 
                                width: '95%', 
                                maxWidth: 1100, 
                                alignSelf: 'center',
                                gap: 16
                            }}>
                                <View style={{ flex: 1 }}>
                                    {renderFretboard({ height: '100%', width: '100%' })}
                                </View>
                                <View style={{ width: 320 }}>
                                    <View style={[styles.card, { height: '100%', marginBottom: 0 }]}>
                                        {/* User requested Full Player layout on Mobile Landscape too */}
                                        {renderPlayer(false)}
                                    </View>
                                </View>
                            </View>

                            {/* Pentatonic Section (Full Width if active) */}
                            {scaleType === 'pentatonic' && (
                                <View style={{ width: '95%', maxWidth: 1100, alignSelf: 'center', marginTop: 16, marginBottom: 16 }}>
                                    <View style={styles.card}>
                                        {renderPentatonicSection(isCompactHeight)}
                                    </View>
                                </View>
                            )}

                            {/* Arpeggio Section */}
                            {scaleType === 'arpeggio' && (
                                <View style={{ width: '95%', maxWidth: 1100, alignSelf: 'center', marginTop: 16, marginBottom: 16 }}>
                                    <View style={styles.card}>
                                        {renderHarmonicField(isCompactHeight, true, 'Arpejos')}
                                    </View>
                                </View>
                            )}

                            {/* Bottom: Mode Selector (Swapped from Top) */}
                            {scaleType === 'diatonic' && (
                                <View style={{ width: '95%', maxWidth: 1100, alignSelf: 'center', marginTop: isCompactHeight ? 2 : 5 }}>
                                    <View style={styles.card}>
                                        {renderModeSelector(isCompactHeight, { alignItems: 'flex-start' })}
                                        <View style={{ marginTop: 16, borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 16 }}>
                                            {renderHarmonicField(isCompactHeight)}
                                        </View>
                                    </View>
                                </View>
                            )}
                </View>
            </ScrollView>
        </View>
        </SafeAreaView>
    );
  }

  // 4. MOBILE PORTRAIT (Single ScrollView Layout - Fixes Overlap)
  return (
    <SafeAreaView style={styles.safeArea}>
       <StatusBar barStyle={mode === 'dark' ? "light-content" : "dark-content"} backgroundColor={theme.background} />
       <View style={styles.portraitRoot}>
           {/* Top: Header (Compact on Mobile, Full on Tablet) */}
           <View style={styles.portraitHeader}>
               {renderHeader(isMobile)}
           </View>

           {/* Root Selector (Tom) - Fixed at Top (Below Header, Above Scrollable Content) */}
           <View style={{ paddingHorizontal: 4, paddingBottom: 2, borderBottomWidth: 1, borderBottomColor: theme.border, marginBottom: 0 }}>
                {renderRootSelector(isMobile, false)}
           </View>

           {/* Main Content (Scrollable) */}
           <ScrollView 
              ref={portraitScrollRef}
              style={{ flex: 1 }} 
              contentContainerStyle={{ paddingBottom: 20, paddingTop: 8 }}
              showsVerticalScrollIndicator={false}
           >
                {/* Fretboard: Fixed height container to prevent layout shifts/overlap */}
                <View style={{ height: isMobile ? 380 : 440, paddingHorizontal: 4, marginBottom: 16 }}>
                    {renderFretboard({ flex: 1 })}
                </View>

               {/* Player: Moved right below Fretboard as requested */}
               <View style={{ paddingHorizontal: 12, marginBottom: 16 }}>
                   {renderPlayer(isMobile)}
               </View>

               {/* Controls */}
               <View style={{ paddingHorizontal: 12 }}>
                   <View style={styles.card}>
                        <View style={{ gap: 8 }}>
                            {renderScaleTypeSelector(isMobile)}
                            
                            {scaleType === 'diatonic' ? (
                                <>
                                    {renderModeSelector(isMobile)}
                                    <View style={{ marginTop: 8 }}>
                                        {renderHarmonicField(isMobile, true)}
                                    </View>
                                </>
                            ) : scaleType === 'pentatonic' ? (
                                renderPentatonicSection(isMobile)
                            ) : (
                                /* Arpeggios */
                                <View style={{ marginTop: 8 }}>
                                    {renderHarmonicField(isMobile, true, 'Arpejos')}
                                </View>
                            )}
                        </View>
                   </View>
               </View>
           </ScrollView>
       </View>
    </SafeAreaView>
  );
}

const createStyles = (theme: ThemeColors, isLandscape: boolean, isWeb: boolean, isWideWeb: boolean, isMobile: boolean, isMobileLandscape: boolean) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.background,
  },
  // --- WEB STYLES ---
  webScrollContent: { flexGrow: 1, paddingVertical: 0, paddingHorizontal: 16, alignItems: 'center' },
  webRootContainer: { width: '100%', maxWidth: 1400, gap: 0 },
  webRowContainer: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  webLeftCol: { flex: 3, minWidth: 0 },
  webRightCol: { flex: 2, minWidth: 350, maxWidth: 500, gap: 16 },
  webColumnContainer: { flexDirection: 'column', width: '100%', maxWidth: 800, alignSelf: 'center', gap: 16 },
  
  // --- MOBILE LANDSCAPE STYLES ---
  
  landscapeContainer: { flex: 1, flexDirection: 'row', backgroundColor: theme.background },
  landscapeLeft: { flex: 3, padding: 8, justifyContent: 'center' },
  landscapeRight: { flex: 2, borderLeftWidth: 1, borderLeftColor: theme.border, backgroundColor: theme.surface },

  // --- MOBILE PORTRAIT STYLES ---
  portraitRoot: { flex: 1, flexDirection: 'column' },
  portraitHeader: { 
      paddingHorizontal: 16, 
      paddingBottom: 8,
      paddingTop: Platform.OS === 'android' ? 12 : 8 
  },

  // --- SHARED COMPONENT STYLES ---
  header: { marginBottom: 4 },
  headerCompact: { marginBottom: 4 },
  headerTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  headerTitle: { fontSize: 24, fontWeight: '700', color: theme.text },
  headerSubtitle: { marginTop: 4, fontSize: 13, color: theme.textSecondary, fontWeight: '500' },
  themeToggleBtn: { padding: 8, borderRadius: 8, backgroundColor: theme.chipBg },
  
  card: {
    backgroundColor: theme.card,
    borderRadius: 18,
    padding: 6,
    borderWidth: 1,
    borderColor: theme.border,
    marginBottom: 8,
  },
  sectionContainer: { marginBottom: 4 },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 2, color: theme.textSecondary },
  
  wrapContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  chip: {
    paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12,
    backgroundColor: theme.chipBg, minWidth: 52, alignItems: 'center', marginBottom: 6,
    borderWidth: 2, borderColor: theme.border,
  },
  chipActive: { backgroundColor: theme.chipSelectedBg, borderColor: theme.chipSelectedBg },
  chipText: { fontSize: 16, color: theme.chipText, fontWeight: '500' },
  chipTextActive: { color: theme.chipSelectedText, fontWeight: 'bold' },
  chipIcon: { paddingHorizontal: 12 },

  toggleRow: {
    marginTop: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 12,
  },
  toggleLabel: { fontSize: 14, color: theme.textSecondary, fontWeight: '500' },
  
  patternRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 8 },

  fretboardCard: { 
      backgroundColor: theme.surface, 
      borderRadius: 12, 
      padding: 8, 
      borderWidth: 1, 
      borderColor: theme.border,
      // Shadow for pop
      shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 4, shadowOffset: {width: 0, height: 2}, elevation: 2,
      ...(isWeb ? { maxHeight: 600, overflow: 'hidden' } : {}),
      ...(isMobileLandscape ? { 
          borderWidth: 0, 
          shadowOpacity: 0, 
          elevation: 0, 
          padding: 0, 
          backgroundColor: 'transparent',
          flex: 1,
      } : {})
  },
  fretboardCardLandscape: { height: '100%', justifyContent: 'center', borderWidth: 0, shadowOpacity: 0, elevation: 0 },
  fretboardHeaderRow: { 
      marginBottom: 6, 
      flexDirection: 'row', 
      justifyContent: 'space-between',
      ...(isMobileLandscape ? { display: 'none' } : {}) // Hide header in mobile landscape
  },
  fretboardHeaderText: { color: theme.textSecondary, fontSize: 12, fontWeight: '600' },
  fretboardContainer: { flex: 1, minHeight: isMobileLandscape ? 0 : 180 },
  errorText: { color: theme.error, textAlign: 'center', marginTop: 4 },
  scaleNoteHeader: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 12,
    flexWrap: 'wrap',
  },
  squareNoteBadge: {
    width: 36,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: theme.chipBg,
    borderWidth: 2,
    borderColor: theme.border,
  },
  rootNoteBadge: {
    backgroundColor: theme.chipSelectedBg,
    borderColor: theme.chipSelectedBg,
  },
  noteBadgeText: {
    fontSize: 16,
    color: theme.chipText,
    fontWeight: '600',
  },
  rootNoteBadgeText: {
    color: theme.chipSelectedText,
  },
  blueNoteBadge: {
    borderColor: '#3b82f6',
  },
  blueNoteBadgeText: {
    color: '#3b82f6',
    fontWeight: '700',
  },
  activeNoteBadge: {
    backgroundColor: theme.text,
    borderColor: theme.text,
  },
  activeNoteBadgeText: {
    color: theme.background,
    fontWeight: '700',
  },
});
