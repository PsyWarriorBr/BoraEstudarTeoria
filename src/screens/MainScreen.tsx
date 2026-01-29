import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Switch, SafeAreaView, useWindowDimensions, StatusBar, Platform } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';
import { Ionicons } from '@expo/vector-icons';
import { NOTES } from '../lib/constants';
import { MODES, generate3NPS, getFretMidi } from '../lib/music';
import { getPentatonicScale, PentatonicType } from '../lib/pentatonic';
import { generate2NPS, transposePositions } from '../lib/generateShape2NPS';
import { getModeSpelling, getPentatonicSpelling, AccidentalPreference } from '../lib/noteSpelling';
import FretboardGrid, { FretboardGridRef } from '../components/FretboardGrid';
import ScalePlayer from '../components/ScalePlayer';
import PentatonicHelp from '../components/PentatonicHelp';
import { useTheme } from '../lib/themeContext';
import { ThemeColors } from '../lib/theme';
import { AccordionItem, TabControl } from '../components/ResponsiveLayout';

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

  useEffect(() => {
    async function unlock() {
      if (Platform.OS !== 'web') {
        try {
          await ScreenOrientation.unlockAsync();
        } catch (e) {
          console.warn('ScreenOrientation unlock failed', e);
        }
      }
    }
    unlock();
  }, []);

  const [rootNoteIndex, setRootNoteIndex] = useState(0); // C
  const [modeIndex, setModeIndex] = useState(0); // Ionian
  const [scaleType, setScaleType] = useState<'diatonic' | 'pentatonic'>('diatonic');
  const [pentatonicSubType, setPentatonicSubType] = useState<PentatonicType>('major');
  const [pentatonicPattern, setPentatonicPattern] = useState(1);
  const [showOctaveRepetition, setShowOctaveRepetition] = useState(false);
  const [accidentalPreference, setAccidentalPreference] = useState<AccidentalPreference>('sharp');
  const [showAllNotes, setShowAllNotes] = useState(false);
  const [isPlayerRunning, setIsPlayerRunning] = useState(false);
  
  // Layout State
  const [expandedSection, setExpandedSection] = useState<string | null>('config');
  const [activeTab, setActiveTab] = useState<string>('config');

  // Logic
  const spelling = useMemo(() => {
    if (scaleType === 'pentatonic') {
        return getPentatonicSpelling(rootNoteIndex, pentatonicSubType, accidentalPreference);
    }
    const result = getModeSpelling(rootNoteIndex, modeIndex);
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

  const shapeData = useMemo(() => {
    if (scaleType === 'diatonic') {
        return generate3NPS(rootNoteIndex, modeIndex, deterministicHint);
    } else {
        const pentaNotes = getPentatonicScale(rootNoteIndex, 0, pentatonicSubType);
        const baseResult = generate2NPS(pentaNotes, rootNoteIndex, pentatonicPattern);
        
        if (!baseResult.valid) return baseResult;

        let finalNotes = baseResult.notes;
        if (showOctaveRepetition) {
             const octaveNotes = transposePositions(baseResult.notes, 12);
             const validOctaveNotes = octaveNotes.filter(n => n.fret <= 24);
             finalNotes = [...finalNotes, ...validOctaveNotes];
        }

        return { notes: finalNotes, valid: true };
    }
  }, [rootNoteIndex, modeIndex, deterministicHint, scaleType, pentatonicSubType, pentatonicPattern, showOctaveRepetition]);

  const shapeNotes = shapeData.notes;

  const focusKey = useMemo(() => {
    const base =
      scaleType === 'diatonic'
        ? `D|${rootNoteIndex}|${modeIndex}`
        : `P|${rootNoteIndex}|${pentatonicSubType}|${pentatonicPattern}`;
    const extra = `|oct${showOctaveRepetition ? 1 : 0}|all${showAllNotes ? 1 : 0}`;
    return base + extra;
  }, [scaleType, rootNoteIndex, modeIndex, pentatonicSubType, pentatonicPattern, showOctaveRepetition, showAllNotes]);

  useEffect(() => {
    if (!shapeData.valid) return;
    if (shapeNotes.length === 0) return;
    if (isPlayerRunning) return;
    const frets = shapeNotes.map(n => n.fret).filter(f => f > 0);
    if (frets.length === 0) return;
    const minFret = Math.min(...frets);
    const maxFret = Math.max(...frets);
    fretboardRef.current?.focusShape(minFret, maxFret, 'shape-change');
  }, [focusKey, isPlayerRunning, shapeData.valid, shapeNotes]);

  const playerSequence = useMemo(() => {
    return shapeNotes.map(n => getFretMidi(n.stringIndex, n.fret));
  }, [shapeNotes]);

  const handleNoteTick = useCallback((index: number) => {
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

  // --- RENDER COMPONENT FRAGMENTS ---

  const renderHeader = (compact = false) => (
    <View style={[styles.header, compact && styles.headerCompact]}>
      <View style={styles.headerTopRow}>
        <View style={{ flex: 1 }}>
            <Text style={[styles.headerTitle, compact && { fontSize: 20 }]}>
                {scaleType === 'diatonic' ? 'Modos Gregos (3NPS)' : 'Pentatônicas (2NPS)'}
            </Text>
            <Text style={styles.headerSubtitle}>
                {`Tom: ${spelling.rootName}`}
                {scaleType === 'diatonic' && ` • ${MODES[modeIndex].name}`}
                {scaleType === 'pentatonic' && (pentatonicSubType === 'major' ? ' • Maior' : ' • Menor')}
            </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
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

  const renderScaleTypeSelector = (compact = false) => (
      <View style={[styles.sectionContainer, compact && { marginBottom: 8 }]}>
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
        </View>
      </View>
  );

  const renderPentatonicSelector = (compact = false) => (
      <View style={[styles.sectionContainer, compact && { marginBottom: 8 }]}>
        {/* Type Selector */}
        <Text style={[styles.sectionTitle, compact && { marginBottom: 4, fontSize: 13 }]}>Tipo de Pentatônica</Text>
        <View style={[styles.wrapContainer, compact && { gap: 6 }]}>
            <TouchableOpacity 
                style={[styles.chip, compact && { paddingVertical: 4, height: 32, paddingHorizontal: 8 }, pentatonicSubType === 'major' && styles.chipActive]}
                onPress={() => setPentatonicSubType('major')}
            >
                <Text style={[styles.chipText, compact && { fontSize: 12 }, pentatonicSubType === 'major' && styles.chipTextActive]}>Maior</Text>
            </TouchableOpacity>
            <TouchableOpacity 
                style={[styles.chip, compact && { paddingVertical: 4, height: 32, paddingHorizontal: 8 }, pentatonicSubType === 'minor' && styles.chipActive]}
                onPress={() => setPentatonicSubType('minor')}
            >
                <Text style={[styles.chipText, compact && { fontSize: 12 }, pentatonicSubType === 'minor' && styles.chipTextActive]}>Menor</Text>
            </TouchableOpacity>

            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginLeft: 24 }}>
                {[1, 2, 3, 4, 5].map(p => (
                    <TouchableOpacity 
                        key={p}
                        style={[
                            styles.chip, 
                            { width: 32, height: 32, minWidth: 32, paddingHorizontal: 0, paddingVertical: 0, justifyContent: 'center', alignItems: 'center', borderRadius: 16 },
                            pentatonicPattern === p && styles.chipActive
                        ]}
                        onPress={() => handlePentatonicPatternChange(p)}
                    >
                        <Text style={[styles.chipText, compact && { fontSize: 12 }, pentatonicPattern === p && styles.chipTextActive]}>{p}</Text>
                    </TouchableOpacity>
                ))}
            </View>
        </View>

        {/* Pentatonic Help Info */}
        <View style={{ marginTop: 8 }}>
            <PentatonicHelp type={pentatonicSubType} />
        </View>
      </View>
  );

  const renderRootSelector = (compact = false) => (
      <View style={[styles.sectionContainer, compact && { marginBottom: 8 }]}>
        <Text style={[styles.sectionTitle, compact && { marginBottom: 4, fontSize: 13 }]}>Tom Base</Text>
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

  const renderModeSelector = (compact = false) => (
      <View style={[styles.sectionContainer, compact && { marginBottom: 8 }]}>
        <Text style={[styles.sectionTitle, compact && { marginBottom: 4, fontSize: 13 }]}>Modo Grego</Text>
        <View style={[styles.wrapContainer, compact && { gap: 6 }]}>
          {MODES.map((m, idx) => (
            <TouchableOpacity 
              key={m.name}
              style={[styles.chip, compact && { paddingVertical: 4, paddingHorizontal: 8, height: 32 }, modeIndex === idx && styles.chipActive]}
              onPress={() => setModeIndex(idx)}
            >
              <Text style={[styles.chipText, compact && { fontSize: 12 }, modeIndex === idx && styles.chipTextActive]}>
                {m.name}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
  );

  const renderDiatonicOptions = () => (
      <View style={styles.sectionContainer}>
        <View style={styles.toggleRow}>
          <Text style={styles.toggleLabel}>Mostrar notas fora do shape</Text>
          <Switch 
            value={showAllNotes}
            onValueChange={setShowAllNotes}
            trackColor={{ false: theme.border, true: theme.buttonBg }}
            thumbColor={"#f4f3f4"}
          />
        </View>
      </View>
  );

  const renderPentatonicOptions = () => (
      <View style={styles.sectionContainer}>
        <Text style={styles.sectionTitle}>Tipo de Pentatônica</Text>
        <View style={styles.wrapContainer}>
          <TouchableOpacity 
              style={[styles.chip, pentatonicSubType === 'major' && styles.chipActive]}
              onPress={() => setPentatonicSubType('major')}
          >
              <Text style={[styles.chipText, pentatonicSubType === 'major' && styles.chipTextActive]}>Maior</Text>
          </TouchableOpacity>
          <TouchableOpacity 
              style={[styles.chip, pentatonicSubType === 'minor' && styles.chipActive]}
              onPress={() => setPentatonicSubType('minor')}
          >
              <Text style={[styles.chipText, pentatonicSubType === 'minor' && styles.chipTextActive]}>Menor</Text>
          </TouchableOpacity>
        </View>
        
        <PentatonicHelp type={pentatonicSubType} />
        
        <Text style={[styles.sectionTitle, { marginTop: 16 }]}>Desenho (Pattern)</Text>
        <View style={styles.patternRow}>
          <TouchableOpacity 
            style={[styles.chip, styles.chipIcon]}
            onPress={() => handlePentatonicPatternChange(pentatonicPattern - 1)}
          >
            <Text style={styles.chipText}>◀</Text>
          </TouchableOpacity>
          <Text style={styles.toggleLabel}>Shape {pentatonicPattern}/5</Text>
          <TouchableOpacity 
            style={[styles.chip, styles.chipIcon]}
            onPress={() => handlePentatonicPatternChange(pentatonicPattern + 1)}
          >
            <Text style={styles.chipText}>▶</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.chip} onPress={handlePentatonicPatternReset}>
            <Text style={styles.chipText}>Reset</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.wrapContainer}>
            {[1, 2, 3, 4, 5].map(p => (
            <TouchableOpacity 
                key={p}
                style={[styles.chip, pentatonicPattern === p && styles.chipActive]}
                onPress={() => handlePentatonicPatternChange(p)}
            >
                <Text style={[styles.chipText, pentatonicPattern === p && styles.chipTextActive]}>{p}</Text>
            </TouchableOpacity>
            ))}
        </View>
      </View>
  );

  const renderPlayer = (compact = false) => (
    <ScalePlayer 
      sequence={playerSequence} 
      onTick={handleNoteTick} 
      onPlayStateChange={handlePlayStateChange}
      compact={compact}
    />
  );

  const renderFretboard = (style?: any) => (
    <View style={[styles.fretboardCard, isLandscape && styles.fretboardCardLandscape, style]}>
      <View style={styles.fretboardHeaderRow}>
        <Text style={styles.fretboardHeaderText}>Braço (Fretboard)</Text>
      </View>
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
          forceFit={isMobileLandscape}
        />
        {!shapeData.valid && (
          <Text style={styles.errorText}>Shape não cabe no braço!</Text>
        )}
      </View>
    </View>
  );

  // --- MAIN LAYOUTS ---

  // 1. WEB LAYOUT (Legacy maintained)
  if (isWeb) {
    return (
        <SafeAreaView style={styles.safeArea}>
            <StatusBar barStyle={mode === 'dark' ? "light-content" : "dark-content"} backgroundColor={theme.background} />
            <ScrollView contentContainerStyle={styles.webScrollContent}>
                <View style={styles.webRootContainer}>
                    {isWideWeb ? (
                        <View style={styles.webRowContainer}>
                            <View style={styles.webLeftCol}>{renderFretboard()}</View>
                            <View style={styles.webRightCol}>
                                {renderHeader()}
                                <View style={styles.card}>
                                    {renderScaleTypeSelector()}
                                    {renderRootSelector()}
                                    {scaleType === 'diatonic' && renderModeSelector()}
                                    {scaleType === 'diatonic' ? renderDiatonicOptions() : renderPentatonicOptions()}
                                </View>
                                <View style={styles.card}>{renderPlayer()}</View>
                            </View>
                        </View>
                    ) : (
                        <View style={styles.webColumnContainer}>
                            {renderHeader()}
                            <View style={styles.card}>
                                {renderScaleTypeSelector()}
                                {renderRootSelector()}
                                {scaleType === 'diatonic' && renderModeSelector()}
                                {scaleType === 'diatonic' ? renderDiatonicOptions() : renderPentatonicOptions()}
                            </View>
                            {renderFretboard()}
                            <View style={styles.card}>{renderPlayer()}</View>
                        </View>
                    )}
                </View>
            </ScrollView>
        </SafeAreaView>
    );
  }

  // 2. LANDSCAPE (Mobile & Tablet) - 2 Column Layout
  if (isLandscape) {
      return (
        <SafeAreaView style={styles.safeArea}>
           <StatusBar hidden={true} />
           <View style={styles.landscapeContainer}>
               {/* LEFT: Fretboard Hero - Takes priority space */}
               <View style={styles.landscapeLeft}>
                   {renderFretboard()}
               </View>
               
               {/* RIGHT: Tabbed Controls - Scrollable panel */}
               <View style={styles.landscapeRight}>
                   <TabControl 
                      theme={theme}
                      activeTab={activeTab}
                      onTabChange={setActiveTab}
                      tabs={[
                          { key: 'config', label: 'Escala', icon: 'settings-outline' },
                          { key: 'player', label: 'Player', icon: 'play-circle-outline' },
                          { key: 'info', label: 'Info', icon: 'information-circle-outline' }
                      ]}
                   >
                       <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 20 }}>
                           {activeTab === 'config' && (
                               <View style={{ gap: 16 }}>
                                   {renderScaleTypeSelector()}
                                   {renderRootSelector()}
                                   {scaleType === 'diatonic' && renderModeSelector()}
                                   {scaleType === 'diatonic' ? renderDiatonicOptions() : renderPentatonicOptions()}
                               </View>
                           )}
                           {activeTab === 'player' && (
                               <View>
                                   <Text style={styles.sectionTitle}>Player</Text>
                                   {renderPlayer()}
                               </View>
                           )}
                           {activeTab === 'info' && (
                               <View>
                                   {renderHeader(true)}
                               </View>
                           )}
                       </ScrollView>
                   </TabControl>
               </View>
           </View>
        </SafeAreaView>
      );
  }

  // 4. MOBILE PORTRAIT (Single ScrollView Layout - Fixes Overlap)
  return (
    <SafeAreaView style={styles.safeArea}>
       <StatusBar barStyle={mode === 'dark' ? "light-content" : "dark-content"} backgroundColor={theme.background} />
       <View style={styles.portraitRoot}>
           {/* Top: Compact Header */}
           <View style={styles.portraitHeader}>
               {renderHeader(true)}
           </View>

           {/* Main Content (Scrollable) */}
           <ScrollView 
              style={{ flex: 1 }} 
              contentContainerStyle={{ paddingBottom: 20 }}
              showsVerticalScrollIndicator={false}
           >
               {/* Toggle for Diatonic: Shown above Fretboard */}
               {scaleType === 'diatonic' && (
                   <View style={{ paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                       <Text style={{ fontSize: 13, color: theme.textSecondary, fontWeight: '500' }}>Mostrar notas fora do shape</Text>
                       <Switch 
                           value={showAllNotes}
                           onValueChange={setShowAllNotes}
                           trackColor={{ false: theme.border, true: theme.buttonBg }}
                           thumbColor={"#f4f3f4"}
                           style={{ transform: [{ scaleX: 0.8 }, { scaleY: 0.8 }] }}
                       />
                   </View>
               )}

               {/* Fretboard: Fixed height container to prevent layout shifts/overlap */}
               <View style={{ height: 380, paddingHorizontal: 4, marginBottom: 16 }}>
                   {renderFretboard({ flex: 1 })}
               </View>

               {/* Player: Moved right below Fretboard as requested */}
               <View style={{ paddingHorizontal: 12, marginBottom: 16 }}>
                   {renderPlayer(true)}
               </View>

               {/* Controls */}
               <View style={{ paddingHorizontal: 12 }}>
                   <AccordionItem 
                            title={expandedSection === 'config' ? "" : `Config: ${spelling.rootName} • ${scaleType === 'diatonic' ? 'Diatônica' : 'Pentatônica'}`}
                            isOpen={expandedSection === 'config'}
                            onToggle={() => setExpandedSection(expandedSection === 'config' ? null : 'config')}
                            theme={theme}
                         >
                             <View style={{ gap: 8 }}>
                                 {renderScaleTypeSelector(true)}
                                 {renderRootSelector(true)}
                                 {/* Move Mode Selector here for better visibility if Diatonic */}
                                 {scaleType === 'diatonic' && renderModeSelector(true)}
                                 {scaleType === 'pentatonic' && renderPentatonicSelector(true)}
                             </View>
                         </AccordionItem>

                   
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
  webScrollContent: { flexGrow: 1, paddingVertical: 20, paddingHorizontal: 16, alignItems: 'center' },
  webRootContainer: { width: '100%', maxWidth: 1400, gap: 24 },
  webRowContainer: { flexDirection: 'row', alignItems: 'flex-start', gap: 32 },
  webLeftCol: { flex: 3, minWidth: 0 },
  webRightCol: { flex: 2, minWidth: 350, maxWidth: 500, gap: 24 },
  webColumnContainer: { flexDirection: 'column', width: '100%', maxWidth: 800, alignSelf: 'center', gap: 24 },
  
  // --- MOBILE LANDSCAPE STYLES ---
  
  landscapeContainer: { flex: 1, flexDirection: 'row', backgroundColor: theme.background },
  landscapeLeft: { flex: 3, padding: 8, justifyContent: 'center' },
  landscapeRight: { flex: 2, borderLeftWidth: 1, borderLeftColor: theme.border, backgroundColor: theme.surface },

  // --- MOBILE PORTRAIT STYLES ---
  portraitRoot: { flex: 1, flexDirection: 'column' },
  portraitHeader: { 
      paddingHorizontal: 16, 
      paddingBottom: 8,
      paddingTop: Platform.OS === 'android' ? 48 : 8 
  },

  // --- SHARED COMPONENT STYLES ---
  header: { marginBottom: 12 },
  headerCompact: { marginBottom: 4 },
  headerTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  headerTitle: { fontSize: 24, fontWeight: '700', color: theme.text },
  headerSubtitle: { marginTop: 4, fontSize: 13, color: theme.textSecondary, fontWeight: '500' },
  themeToggleBtn: { padding: 8, borderRadius: 8, backgroundColor: theme.chipBg },
  
  card: {
    backgroundColor: theme.card,
    borderRadius: 18,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.border,
    marginBottom: 16,
  },
  sectionContainer: { marginBottom: 16 },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 10, color: theme.textSecondary },
  
  wrapContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  chip: {
    paddingHorizontal: 16, paddingVertical: 12, borderRadius: 999,
    backgroundColor: theme.chipBg, minWidth: 52, alignItems: 'center', marginBottom: 6,
    borderWidth: 1, borderColor: theme.border,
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
});
