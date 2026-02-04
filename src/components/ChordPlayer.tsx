import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Tone from 'tone';
import { NOTES } from '../lib/constants';
import { audioEngine } from '../lib/audio';
import { ThemeColors } from '../lib/theme';
import { useTheme } from '../lib/themeContext';
import { getChordMidiNotes } from '../lib/midiUtils';

interface ChordPlayerProps {
    chordNotes: string[]; // ["Do", "Mi", "Sol"]
    rootNote: string; // "Do"
    compact?: boolean;
}

type StrumMode = 'up' | 'down' | 'block';

export default function ChordPlayer({ chordNotes, rootNote, compact = false }: ChordPlayerProps) {
    const { theme } = useTheme();
    const [isPlaying, setIsPlaying] = useState(false);
    const [mode, setMode] = useState<StrumMode>('up');
    const [strumSpeed, setStrumSpeed] = useState(30); // ms

    const midiNotes = React.useMemo(() => getChordMidiNotes(chordNotes, rootNote), [chordNotes, rootNote]);
    
    // Refs for playback management
    const isMounted = useRef(true);
    const timeoutsRef = useRef<NodeJS.Timeout[]>([]);

    useEffect(() => {
        isMounted.current = true;
        return () => { 
            isMounted.current = false; 
            stopAll();
        };
    }, []);

    // Stop logic
    const stopAll = useCallback(async () => {
        // Clear JS timeouts
        timeoutsRef.current.forEach(t => clearTimeout(t));
        timeoutsRef.current = [];
        
        // Stop any playing sound
        await audioEngine.stopAll();
        
        if (isMounted.current) setIsPlaying(false);
    }, []);

    // Play logic
    const handlePlay = useCallback(async () => {
        if (midiNotes.length === 0) return;

        // Reset previous
        await stopAll();
        if (isMounted.current) setIsPlaying(true);

        // Ensure Audio Context
        if (Tone.context.state !== 'running') {
            await Tone.start();
        }
        
        // Init Samples
        await audioEngine.init();
        if (!isMounted.current) return;
        await audioEngine.preloadNotes(midiNotes);
        if (!isMounted.current) return;

        // Determine execution order
        let sequence = [...midiNotes];
        if (mode === 'down') sequence.reverse();
        // Block mode uses original sequence but 0 delay

        const strumMs = mode === 'block' ? 0 : strumSpeed;

        // Play Chord
        audioEngine.playChord(sequence, 127, strumMs);

        // Auto-reset 'isPlaying' state after duration
        // Approximate duration = (sequence.length * delay) + note_sustain (e.g. 2s)
        const totalDurationMs = (sequence.length * strumMs) + 1500;
        const t = setTimeout(() => {
            if (isMounted.current) setIsPlaying(false);
        }, totalDurationMs);
        
        timeoutsRef.current.push(t);

    }, [midiNotes, mode, strumSpeed, stopAll]);

    const styles = getStyles(theme, compact);

    return (
        <View style={styles.container}>
            <View style={styles.controlsRow}>
                {/* Play/Stop Button */}
                <TouchableOpacity 
                    style={[styles.playButton, isPlaying ? styles.stopButton : {}]}
                    onPress={isPlaying ? stopAll : handlePlay}
                >
                    <Ionicons name={isPlaying ? "square" : "play"} size={16} color="white" />
                    <Text style={styles.playButtonText}>
                        {isPlaying ? "Parar" : "Tocar Acorde"}
                    </Text>
                </TouchableOpacity>

                {/* Mode Selector */}
                <View style={styles.modeSelector}>
                    <TouchableOpacity 
                        style={[styles.modeBtn, mode === 'up' && styles.modeBtnActive]}
                        onPress={() => setMode('up')}
                        disabled={isPlaying}
                    >
                        <Ionicons name="arrow-up" size={14} color={mode === 'up' ? '#fff' : theme.textSecondary} />
                    </TouchableOpacity>
                    <TouchableOpacity 
                        style={[styles.modeBtn, mode === 'down' && styles.modeBtnActive]}
                        onPress={() => setMode('down')}
                        disabled={isPlaying}
                    >
                         <Ionicons name="arrow-down" size={14} color={mode === 'down' ? '#fff' : theme.textSecondary} />
                    </TouchableOpacity>
                    <TouchableOpacity 
                        style={[styles.modeBtn, mode === 'block' && styles.modeBtnActive]}
                        onPress={() => setMode('block')}
                        disabled={isPlaying}
                    >
                         <Ionicons name="flash" size={14} color={mode === 'block' ? '#fff' : theme.textSecondary} />
                    </TouchableOpacity>
                </View>
            </View>
        </View>
    );
}

const getStyles = (theme: ThemeColors, compact: boolean) => StyleSheet.create({
    container: {
        marginTop: 12,
        paddingTop: 12,
        borderTopWidth: 1,
        borderTopColor: theme.border,
    },
    controlsRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
    },
    playButton: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: theme.success,
        paddingVertical: 8,
        paddingHorizontal: 16,
        borderRadius: 8,
        gap: 6,
        flex: 1,
        justifyContent: 'center',
    },
    stopButton: {
        backgroundColor: theme.error,
    },
    playButtonText: {
        color: '#fff',
        fontWeight: 'bold',
        fontSize: 14,
    },
    modeSelector: {
        flexDirection: 'row',
        backgroundColor: theme.chipBg,
        borderRadius: 8,
        padding: 2,
    },
    modeBtn: {
        padding: 8,
        borderRadius: 6,
        minWidth: 32,
        alignItems: 'center',
        justifyContent: 'center',
    },
    modeBtnActive: {
        backgroundColor: theme.primary,
    },
});
