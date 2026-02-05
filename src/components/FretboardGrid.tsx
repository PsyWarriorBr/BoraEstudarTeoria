import React, { useRef, useEffect, useMemo, useCallback, useImperativeHandle, forwardRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NOTES, STRING_TUNING, FRET_COUNT } from '../lib/constants';
import { FretboardNote, getFretMidi } from '../lib/music';
import { useTheme } from '../lib/themeContext';
import { ThemeColors } from '../lib/theme';
import { getChromaticName, AccidentalPreference } from '../lib/noteSpelling';

export interface FretboardGridRef {
  scrollToFret: (fretNumber: number, animated?: boolean) => void;
  ensureVisible: (targetFret: number) => void;
  focusShape: (minFret: number, maxFret: number, reason?: string) => void;
  ensureShapeVisible: (minFret: number, maxFret: number, reason?: string) => void;
}

interface Props {
  shapeNotes: FretboardNote[];
  showAllNotes: boolean;
  rootNoteIndex: number;
  activeNotePosition?: { stringIndex: number; fret: number } | null;
  isPlaying?: boolean;
  noteNamePreference?: AccidentalPreference;
  spelledScaleNames?: string[];
  octaveShift?: 0 | 12;
  forceFit?: boolean;
  overrideRange?: { min: number; max: number };
}

const clamp = (val: number, min: number, max: number) => Math.min(Math.max(val, min), max);

const GRID_HEADER_HEIGHT = 30;
const NUM_STRINGS = 6;
const MARGIN_FRETS = 1;
const DOT_SIZE_FACTOR = 0.65; // dot = 65% of cell min dimension

const MIN_DOT_SIZE = 24;
const MAX_DOT_SIZE = 42;
const MIN_CELL_WIDTH = 34;
const MAX_CELL_WIDTH = 100;
const MIN_CELL_HEIGHT = 32;
const MAX_CELL_HEIGHT = 60;

type ViewportMetrics = {
  minFret: number;
  maxFret: number;
  visibleStartFret: number;
  visibleEndFret: number;
  visibleFrets: number;
  cellWidth: number;
  cellHeight: number;
  dotSize: number;
  isWindowed: boolean;
};

const FretboardGrid = forwardRef<FretboardGridRef, Props>(({ shapeNotes, showAllNotes, rootNoteIndex, activeNotePosition, isPlaying, noteNamePreference = 'sharp', spelledScaleNames, octaveShift = 0, forceFit, overrideRange }, ref) => {
  const { theme } = useTheme();
  const [gridSize, setGridSize] = useState({ width: 0, height: 0 });
  const [manualWindowStart, setManualWindowStart] = useState<number | null>(null);

  const effectiveOctaveShift = octaveShift ?? 0;
  
  // Effective minimum dimensions based on forceFit
  const effectiveMinDot = forceFit ? 14 : MIN_DOT_SIZE;
  const effectiveMinCellW = forceFit ? 20 : MIN_CELL_WIDTH;
  const effectiveMinCellH = forceFit ? 20 : MIN_CELL_HEIGHT;
  
  // Lock scroll/updates while playing to prevent "dancing"
  const isLocked = isPlaying;

  const displayShapeNotes = useMemo(() => {
    if (!shapeNotes || shapeNotes.length === 0) return [];
    return shapeNotes
      .map(n => ({
        ...n,
        fret: n.fret + effectiveOctaveShift,
      }))
      .filter(n => n.fret >= 0 && n.fret <= FRET_COUNT);
  }, [shapeNotes, effectiveOctaveShift]);

  // Optimization: Map for O(1) lookup during render
  const shapeNotesMap = useMemo(() => {
    const map = new Map<string, FretboardNote>();
    displayShapeNotes.forEach(n => {
        map.set(`${n.stringIndex}-${n.fret}`, n);
    });
    return map;
  }, [displayShapeNotes]);

  const effectiveActiveNote = useMemo(() => {
    if (!activeNotePosition) return null;
    return {
      ...activeNotePosition,
      fret: activeNotePosition.fret + effectiveOctaveShift,
    };
  }, [activeNotePosition, effectiveOctaveShift]);

  // Determine Shape Bounds
  const { minFret, maxFret, anchorFret, hasShapeFrets } = useMemo(() => {
    const frets = displayShapeNotes
      .map(n => n.fret)
      .filter(f => f > 0);

    let min = 1;
    let max = 1;
    let hasFrets = false;

    if (frets.length > 0) {
      min = Math.min(...frets);
      max = Math.max(...frets);
      hasFrets = true;
    }

    if (overrideRange) {
        if (!hasFrets) {
            min = overrideRange.min;
            max = overrideRange.max;
        } else {
            min = Math.min(min, overrideRange.min);
            max = Math.max(max, overrideRange.max);
        }
    }

    const rootFrets = displayShapeNotes
      .filter(n => n.interval === 0 && n.fret > 0)
      .map(n => n.fret);

    const anchor = rootFrets.length > 0 ? Math.min(...rootFrets) : min;

    return { 
      minFret: min, 
      maxFret: max,
      anchorFret: anchor,
      hasShapeFrets: hasFrets || !!overrideRange,
    };
  }, [displayShapeNotes, overrideRange]);

  // Compute Viewport Logic
  const viewport = useMemo((): ViewportMetrics => {
    const containerWidth = gridSize.width;
    const containerHeight = gridSize.height;

    // Fallback if size not measured yet
    if (containerWidth <= 0 || containerHeight <= GRID_HEADER_HEIGHT + 1) {
        return {
            minFret, maxFret, visibleStartFret: 1, visibleEndFret: 12, visibleFrets: 12,
            cellWidth: 60, cellHeight: 50, dotSize: MIN_DOT_SIZE, isWindowed: false
        };
    }

    // Use fixed width for the left column to avoid layout loops
    const FIXED_COL_PIXELS = 80;
    const availableWidth = Math.max(0, containerWidth - FIXED_COL_PIXELS);
    const usableHeight = Math.max(0, containerHeight - GRID_HEADER_HEIGHT);
    
    // 1. Calculate ideal cell height based on available height
    // cellHeight = clamp(MIN_CELL_H, height * CELLH_FACTOR, MAX_CELL_H)
    // We simply divide usableHeight by NUM_STRINGS, then clamp.
    const rawCellHeight = usableHeight / NUM_STRINGS;
    const cellHeight = clamp(rawCellHeight, effectiveMinCellH, MAX_CELL_HEIGHT);

    // 2. Determine how many frets fit horizontally
    // cellWidth = clamp(MIN_CELL_W, width * CELL_FACTOR, MAX_CELL_W)
    // We calculate based on fitting the shape.
    
    const shapeStart = Math.max(1, minFret - MARGIN_FRETS);
    const shapeEnd = Math.min(FRET_COUNT, maxFret + MARGIN_FRETS);
    const shapeSpan = shapeEnd - shapeStart + 1;

    let visibleStart = shapeStart;
    let visibleCount = shapeSpan;
    let isWindowed = false;

    // Try to fit the shape
    const potentialCellWidth = availableWidth / shapeSpan;

    if (potentialCellWidth < effectiveMinCellW) {
        // Shape is too wide to fit with minimum cell width -> enable windowing
        isWindowed = true;
        const maxFitFrets = Math.floor(availableWidth / effectiveMinCellW);
        visibleCount = Math.max(4, maxFitFrets); // At least 4 frets

        // Handle manual window navigation
        if (manualWindowStart !== null) {
            visibleStart = manualWindowStart;
        } else {
             visibleStart = shapeStart;
        }
    } else if (potentialCellWidth > MAX_CELL_WIDTH) {
        // Shape is narrow, cells would be huge -> add padding frets
        const maxFitFrets = Math.floor(availableWidth / MAX_CELL_WIDTH);
        visibleCount = Math.max(shapeSpan, maxFitFrets);
        
        // Center the shape in the larger view
        if (visibleCount > shapeSpan) {
            const extra = visibleCount - shapeSpan;
            visibleStart = Math.max(1, shapeStart - Math.floor(extra / 2));
        }
    } else {
        // Fits perfectly within constraints
        visibleCount = shapeSpan;
    }

    // Clamp visibleStart/End
    if (visibleStart < 1) visibleStart = 1;
    if (visibleStart + visibleCount - 1 > FRET_COUNT) {
        visibleStart = Math.max(1, FRET_COUNT - visibleCount + 1);
    }
    const visibleEnd = visibleStart + visibleCount - 1;

    // Recalculate cellWidth based on final visibleCount
    const safeVisibleCount = visibleCount > 0 ? visibleCount : 1;
    const cellWidth = availableWidth / safeVisibleCount;

    // Calculate dot size
    // dotSize = clamp(MIN_DOT, width * DOT_FACTOR, MAX_DOT)
    // Here we base it on cell dimensions
    const minDim = Math.min(cellWidth, cellHeight);
    const dotSize = clamp(minDim * DOT_SIZE_FACTOR, effectiveMinDot, MAX_DOT_SIZE);

    return {
        minFret, maxFret,
        visibleStartFret: visibleStart,
        visibleEndFret: visibleEnd,
        visibleFrets: visibleCount,
        cellWidth,
        cellHeight,
        dotSize,
        isWindowed
    };
  }, [minFret, maxFret, gridSize.width, gridSize.height, manualWindowStart, effectiveMinCellH, effectiveMinCellW, effectiveMinDot]);

  // Styles
  // Use a fixed or proportional width for the fixed column, but decouple it from cellWidth to avoid loops if possible.
  // Actually, we subtracted FIXED_COL_PIXELS from availableWidth, so we should try to match that.
  // However, the original design wanted fret0Width proportional.
  // To avoid loops: fret0Width must NOT change total width in a way that triggers layout change.
  // We used FIXED_COL_PIXELS (80) for calculation. Let's stick to it for the styles or derive it safely.
  // Let's make the fixed column explicitly 80px wide in styles to match calculation.
  const fixedColWidth = 80;
  const fret0Width = 40; // Arbitrary part of the 80px

  const styles = useMemo(
    () => createStyles(theme, viewport.cellWidth, fret0Width, fixedColWidth, viewport.dotSize, viewport.cellHeight, forceFit),
    [theme, viewport.cellWidth, fret0Width, fixedColWidth, viewport.dotSize, viewport.cellHeight, forceFit]
  );

  // Ref Methods
  useImperativeHandle(ref, () => ({
    scrollToFret: (fret) => {
        if (isLocked) return;
        setManualWindowStart(fret);
    },
    ensureVisible: (fret) => {
        if (isLocked) return;
        if (fret < viewport.visibleStartFret || fret > viewport.visibleEndFret) {
             setManualWindowStart(Math.max(1, fret - 2));
        }
    },
    focusShape: (min, max, reason) => {
        if (isLocked && reason !== 'play-fallback') return;
        setManualWindowStart(Math.max(1, min - 1));
    },
    ensureShapeVisible: (min, max, reason) => {
        // Force update if it's the play start command
        if (isLocked && reason !== 'play-fallback') return;

        // Check if fully visible
        if (min >= viewport.visibleStartFret && max <= viewport.visibleEndFret) return;
        setManualWindowStart(Math.max(1, min - 1));
    },
  }));

  // Auto-reset manual window when shape changes significantly if it falls out of view
  useEffect(() => {
     if (!viewport.isWindowed) {
         if (manualWindowStart !== null) setManualWindowStart(null);
     }
  }, [viewport.isWindowed, manualWindowStart]);


  const handlePrevWindow = () => {
      const step = Math.floor(viewport.visibleFrets / 2) || 1;
      const newStart = Math.max(1, viewport.visibleStartFret - step);
      setManualWindowStart(newStart);
  };

  const handleNextWindow = () => {
      const step = Math.floor(viewport.visibleFrets / 2) || 1;
      const newStart = Math.min(FRET_COUNT - viewport.visibleFrets + 1, viewport.visibleStartFret + step);
      setManualWindowStart(newStart);
  };

  // Debug Guard: Render Counter
  const renderCount = useRef(0);
  const lastMetrics = useRef<any>({});

  const onLayout = useCallback((event: any) => {
    const { width, height } = event.nativeEvent.layout;
    
    if (__DEV__) {
        renderCount.current++;
        // console.log(`[DEBUG_LOOP] onLayout #${renderCount.current} W:${width} H:${height}`);
        
        // Log changes
        if (lastMetrics.current.width !== width || lastMetrics.current.height !== height) {
            // console.log(`[DEBUG_LOOP] DIMENSION CHANGED! Prev: ${lastMetrics.current.width}x${lastMetrics.current.height} -> New: ${width}x${height}`);
        }
        lastMetrics.current = { width, height };
    }

    // Round values to avoid sub-pixel layout loops on Web
    const roundedWidth = Math.floor(width);
    const roundedHeight = Math.floor(height);

    // Only update if dimensions changed significantly (more than 2px to handle border loops)
    // AND check against the current state to avoid redundant updates
    setGridSize(prev => {
        if (Math.abs(roundedWidth - prev.width) > 2 || Math.abs(roundedHeight - prev.height) > 2) {
            if (__DEV__) console.log(`[DEBUG_LOOP] Updating State: ${prev.width}x${prev.height} -> ${roundedWidth}x${roundedHeight}`);
            return { width: roundedWidth, height: roundedHeight };
        }
        return prev;
    });
  }, []);

  // ... (Rendering Logic) ...
  const strings = [0, 1, 2, 3, 4, 5]; 
  const fretsScrollable = useMemo(
    () => Array.from({ length: viewport.visibleFrets }, (_, i) => viewport.visibleStartFret + i),
    [viewport.visibleFrets, viewport.visibleStartFret],
  );

  return (
    <View style={styles.container} onLayout={onLayout}>
      <View style={styles.fixedColumn}>
        <View style={styles.fixedHeaderCell}><Text style={styles.headerText}>0</Text></View>
        {strings.map((strIndex) => {
           // We pass isActive for fret 0
           const isActive = effectiveActiveNote?.stringIndex === strIndex && effectiveActiveNote?.fret === 0;
           // Find shape note for fret 0
           const shapeNote = shapeNotesMap.get(`${strIndex}-0`);
           
           // Restore logic for string name (show interval if part of shape)
           const openNoteIndex = getFretMidi(strIndex, 0) % 12;
           let stringLabel = getChromaticName(openNoteIndex, noteNamePreference);
           if (shapeNote && spelledScaleNames && spelledScaleNames.length === 7) {
               stringLabel = spelledScaleNames[shapeNote.interval];
           }

           return (
              <View key={`fixed-${strIndex}`} style={styles.fixedRow}>
                    <View style={styles.stringNameContainer}>
                        <Text style={styles.stringNameText}>{stringLabel}</Text>
                    </View>
                    <View style={styles.fret0Container}>
                        <GridCell 
                            strIndex={strIndex}
                            fret={0}
                            shapeNote={shapeNote}
                            showAllNotes={showAllNotes}
                            isActive={isActive}
                            noteNamePreference={noteNamePreference}
                            spelledScaleNames={spelledScaleNames}
                            theme={theme}
                            styles={styles}
                        />
                    </View>
              </View>
           );
        })}
      </View>

      <View style={styles.scrollableArea}>
          <View style={styles.headerRow}>
              {fretsScrollable.map(fret => (
                  <View key={`h-${fret}`} style={styles.headerCell}>
                      <Text style={styles.headerText}>{fret}</Text>
                  </View>
              ))}
          </View>
          {strings.map(strIndex => (
              <View key={`row-${strIndex}`} style={styles.gridRow}>
                  {fretsScrollable.map(fret => {
                      const isActive = effectiveActiveNote?.stringIndex === strIndex && effectiveActiveNote?.fret === fret;
                      const shapeNote = displayShapeNotes.find(n => n.stringIndex === strIndex && n.fret === fret);
                      
                      return (
                        <View key={`cell-${strIndex}-${fret}`} style={styles.gridCell}>
                            <GridCell 
                                strIndex={strIndex}
                                fret={fret}
                                shapeNote={shapeNote}
                                showAllNotes={showAllNotes}
                                isActive={isActive}
                                noteNamePreference={noteNamePreference}
                                spelledScaleNames={spelledScaleNames}
                                theme={theme}
                                styles={styles}
                            />
                        </View>
                      );
                  })}
              </View>
          ))}
      </View>

      {/* Window Controls Overlay */}
      {viewport.isWindowed && (
          <>
            <TouchableOpacity 
                style={[styles.navBtn, styles.navBtnLeft, (viewport.visibleStartFret <= 1 || isLocked) && styles.navBtnDisabled]} 
                onPress={handlePrevWindow}
                disabled={viewport.visibleStartFret <= 1 || isLocked}
            >
                <Ionicons name="chevron-back" size={24} color={theme.text} />
            </TouchableOpacity>
            
            <TouchableOpacity 
                style={[styles.navBtn, styles.navBtnRight, (viewport.visibleEndFret >= FRET_COUNT || isLocked) && styles.navBtnDisabled]} 
                onPress={handleNextWindow}
                disabled={viewport.visibleEndFret >= FRET_COUNT || isLocked}
            >
                <Ionicons name="chevron-forward" size={24} color={theme.text} />
            </TouchableOpacity>
          </>
      )}
    </View>
  );
});

// Optimized Cell Component
const GridCell = React.memo(({ 
    strIndex, 
    fret, 
    shapeNote, 
    showAllNotes, 
    isActive, 
    noteNamePreference, 
    spelledScaleNames, 
    theme, 
    styles 
}: {
    strIndex: number, 
    fret: number, 
    shapeNote?: FretboardNote, 
    showAllNotes: boolean, 
    isActive: boolean, 
    noteNamePreference: AccidentalPreference, 
    spelledScaleNames?: string[], 
    theme: ThemeColors, 
    styles: any 
}) => {
    const noteIndex = getFretMidi(strIndex, fret) % 12;
    const isShape = !!shapeNote;
    const isBlueNote = isShape && shapeNote?.interval === 99;
    const isRoot = isShape && (shapeNote?.isRoot !== undefined ? shapeNote.isRoot : shapeNote?.interval === 0);
    const isVisible = isShape || showAllNotes;
    const isFret0Shape = fret === 0 && isShape;

    const getNoteName = () => {
        if (shapeNote && spelledScaleNames && spelledScaleNames.length === 7) {
            return spelledScaleNames[shapeNote.interval];
        }
        return getChromaticName(noteIndex, noteNamePreference);
    };

    const STRING_THICKNESS = [2.8, 2.4, 2.2, 2.0, 1.8, 1.6];
    const thickness = STRING_THICKNESS[strIndex] || 1.6;
    
    return (
      <>
        {fret > 0 && <View style={styles.fretBar} />}
        {fret === 0 && <View style={[styles.fretBar, styles.nut]} />}
        <View style={[styles.stringLine, { 
            height: thickness, marginTop: -thickness / 2, 
            backgroundColor: theme.textSecondary, opacity: 0.85 
        }]} />
        {isVisible && (
            <View style={[
                styles.noteBubble, 
                isShape && styles.shapeNote,
                isBlueNote && styles.blueNote,
                !isShape && styles.ghostNote,
                isRoot && styles.rootNote,
                isFret0Shape && styles.fret0Highlight,
            ]}>
                <Text style={[styles.noteText, isShape && styles.shapeNoteText, isRoot && styles.rootNoteText]}>
                    {getNoteName()}
                </Text>
                {isActive && (
                  <View style={[
                    styles.activeNoteRing,
                    theme.background === '#F4F4F6' && styles.activeNoteRingLight
                  ]} />
                )}
            </View>
        )}
      </>
    );
});

const createStyles = (theme: ThemeColors, cellWidth: number, fret0Width: number, fixedColWidth: number, dotSize: number, cellHeight: number, forceFit?: boolean) => StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: theme.surface,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.border,
    minHeight: forceFit ? 120 : 200, // Lower minimum height for compact mode
  },
  fixedColumn: {
    width: fixedColWidth,
    borderRightWidth: 1,
    borderRightColor: theme.border,
    backgroundColor: theme.surfaceVariant,
    zIndex: 10,
  },
  scrollableArea: {
    flex: 1,
    flexDirection: 'column',
  },
  fixedHeaderCell: {
    height: GRID_HEADER_HEIGHT,
    justifyContent: 'center',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
  },
  headerRow: {
    flexDirection: 'row',
    height: GRID_HEADER_HEIGHT,
    backgroundColor: theme.surfaceVariant,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
  },
  headerCell: {
    width: cellWidth,
    justifyContent: 'center',
    alignItems: 'center',
    borderRightWidth: 1,
    borderRightColor: theme.border,
  },
  headerText: {
    fontSize: 12,
    color: theme.textSecondary,
    fontWeight: '600',
  },
  fixedRow: {
    height: cellHeight,
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
  },
  gridRow: {
    height: cellHeight,
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
  },
  gridCell: {
    width: cellWidth,
    height: '100%',
    justifyContent: 'center',
    position: 'relative',
    borderRightWidth: 1,
    borderRightColor: theme.border,
  },
  stringNameContainer: {
    width: 40,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: theme.surfaceVariant,
  },
  stringNameText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.primary,
  },
  fret0Container: {
    width: fret0Width,
    justifyContent: 'center',
    position: 'relative',
  },
  fretBar: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: theme.border,
  },
  nut: {
    width: 4,
    backgroundColor: theme.textSecondary,
  },
  stringLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
  },
  noteBubble: {
    width: dotSize,
    height: dotSize,
    borderRadius: dotSize / 2,
    justifyContent: 'center',
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.textSecondary,
    zIndex: 5,
  },
  shapeNote: {
    backgroundColor: theme.primary,
    borderColor: theme.primary,
  },
  blueNote: {
    backgroundColor: '#9C27B0', // Purple 500 - Recomendação: Vibrante e Legível
    borderColor: '#7B1FA2', // Purple 700
  },
  rootNote: {
    backgroundColor: theme.rootNote,
    borderColor: theme.rootNote,
  },
  ghostNote: {
    backgroundColor: theme.surface,
    borderColor: theme.border,
    opacity: 0.5,
  },
  activeNoteRing: {
    position: 'absolute',
    top: -5,
    left: -5,
    right: -5,
    bottom: -5,
    borderWidth: 3,
    borderRadius: 999,
    borderColor: '#FFD700', // Gold/Yellow for better visibility
    zIndex: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 4,
    elevation: 10,
  },
  activeNoteRingLight: {
    borderColor: '#FF4500', // Orange-Red for light mode
  },
  fret0Highlight: {
     // Special style for open string notes if needed
  },
  noteText: {
    fontSize: dotSize * 0.45,
    fontWeight: '700',
    color: theme.text,
  },
  shapeNoteText: {
    color: '#fff',
  },
  rootNoteText: {
    color: '#fff',
  },
  navBtn: {
      position: 'absolute',
      top: '50%',
      marginTop: -20,
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: theme.surface,
      justifyContent: 'center',
      alignItems: 'center',
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.25,
      shadowRadius: 3.84,
      elevation: 5,
      zIndex: 100,
      borderWidth: 1,
      borderColor: theme.border,
  },
  navBtnLeft: {
      left: fixedColWidth + 10,
  },
  navBtnRight: {
      right: 10,
  },
  navBtnDisabled: {
      opacity: 0.3,
      backgroundColor: theme.surfaceVariant,
  }
});

export default FretboardGrid;
