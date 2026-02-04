import React, { useState, useMemo, useEffect } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView } from 'react-native';
import { NOTES } from '../lib/constants';
import { ThemeColors } from '../lib/theme';
import { useTheme } from '../lib/themeContext';
import { parseProgression, suggestPentatonic, PentatonicSuggestion } from '../lib/chords';
import { PentatonicType } from '../lib/pentatonic';

interface Props {
    onApplySuggestion: (rootIndex: number, type: PentatonicType) => void;
}

const PentatonicHarmonyMode: React.FC<Props> = ({ onApplySuggestion }) => {
    const { theme } = useTheme();
    const styles = useMemo(() => createStyles(theme), [theme]);

    // --- State ---
    const [keyRootIndex, setKeyRootIndex] = useState(0); // C
    const [keyType, setKeyType] = useState<'major' | 'minor'>('major');
    const [progressionText, setProgressionText] = useState('');
    
    // --- Computed Suggestions ---
    const suggestions = useMemo(() => {
        if (!progressionText.trim()) return [];

        const chords = parseProgression(progressionText);
        
        // Determine dominant preference based on key context?
        // Simple heuristic: if key is Major, maybe dominant -> major penta (country)?
        // If key is Minor, dominant -> minor penta (blues)?
        // For now, let's stick to the 'minor' (blues/rock) default for dominants as per spec,
        // or add a toggle later.
        const dominantPref = keyType === 'minor' ? 'minor' : 'minor'; 

        return chords.map(chord => suggestPentatonic(chord, dominantPref));
    }, [progressionText, keyType]);

    // --- Handlers ---
    const handleKeyRootChange = (idx: number) => setKeyRootIndex(idx);
    
    return (
        <View style={styles.container}>
            {/* 1. Key Selector */}
            <View style={styles.section}>
                <Text style={styles.sectionTitle}>Estou em qual tom?</Text>
                <View style={styles.keySelectorRow}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.noteScroll}>
                        {NOTES.map((note, idx) => (
                            <TouchableOpacity 
                                key={note}
                                style={[styles.chip, keyRootIndex === idx && styles.chipActive]}
                                onPress={() => handleKeyRootChange(idx)}
                            >
                                <Text style={[styles.chipText, keyRootIndex === idx && styles.chipTextActive]}>{note}</Text>
                            </TouchableOpacity>
                        ))}
                    </ScrollView>
                    
                    <View style={styles.keyTypeToggle}>
                        <TouchableOpacity 
                            style={[styles.typeBtn, keyType === 'major' && styles.typeBtnActive]}
                            onPress={() => setKeyType('major')}
                        >
                            <Text style={[styles.typeBtnText, keyType === 'major' && styles.typeBtnTextActive]}>Maior</Text>
                        </TouchableOpacity>
                        <TouchableOpacity 
                            style={[styles.typeBtn, keyType === 'minor' && styles.typeBtnActive]}
                            onPress={() => setKeyType('minor')}
                        >
                            <Text style={[styles.typeBtnText, keyType === 'minor' && styles.typeBtnTextActive]}>Menor</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </View>

            {/* 2. Progression Input */}
            <View style={styles.section}>
                <Text style={styles.sectionTitle}>Progressão de acordes</Text>
                <TextInput 
                    style={styles.input}
                    placeholder="Ex: C - Am - F - G"
                    placeholderTextColor={theme.textSecondary}
                    value={progressionText}
                    onChangeText={setProgressionText}
                    autoCapitalize="characters"
                />
                <Text style={styles.hintText}>Separe por espaço, hífen ou vírgula.</Text>
            </View>

            {/* 3. Suggestions List */}
            {suggestions.length > 0 && (
                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Sugestões (Toque para aplicar)</Text>
                    <View style={styles.suggestionsList}>
                        {suggestions.map((sug, idx) => (
                            <TouchableOpacity 
                                key={`${sug.chord.originalString}-${idx}`}
                                style={styles.suggestionCard}
                                onPress={() => onApplySuggestion(sug.suggestedRootIndex, sug.suggestedType)}
                            >
                                <View style={styles.chordBadge}>
                                    <Text style={styles.chordText}>{sug.chord.originalString}</Text>
                                </View>
                                <View style={styles.suggestionContent}>
                                    <Text style={styles.suggestionText}>{sug.description}</Text>
                                    <Text style={styles.arrowIcon}>→</Text>
                                </View>
                            </TouchableOpacity>
                        ))}
                    </View>
                </View>
            )}
        </View>
    );
};

const createStyles = (theme: ThemeColors) => StyleSheet.create({
    container: {
        gap: 20,
        paddingBottom: 16,
    },
    section: {
        gap: 8,
    },
    sectionTitle: {
        fontSize: 14,
        fontWeight: '600',
        color: theme.textSecondary,
    },
    keySelectorRow: {
        flexDirection: 'column',
        gap: 12,
    },
    noteScroll: {
        flexGrow: 0,
    },
    chip: {
        backgroundColor: theme.chipBg,
        paddingVertical: 8,
        paddingHorizontal: 12,
        borderRadius: 8,
        marginRight: 8,
        minWidth: 40,
        alignItems: 'center',
    },
    chipActive: {
        backgroundColor: theme.primary,
    },
    chipText: {
        color: theme.chipText,
        fontWeight: '500',
    },
    chipTextActive: {
        color: '#fff',
    },
    keyTypeToggle: {
        flexDirection: 'row',
        backgroundColor: theme.chipBg,
        borderRadius: 8,
        alignSelf: 'flex-start',
        overflow: 'hidden',
    },
    typeBtn: {
        paddingVertical: 8,
        paddingHorizontal: 16,
    },
    typeBtnActive: {
        backgroundColor: theme.primary,
    },
    typeBtnText: {
        color: theme.chipText,
    },
    typeBtnTextActive: {
        color: '#fff',
        fontWeight: '600',
    },
    domPrefToggle: {
        paddingVertical: 4,
        paddingHorizontal: 8,
        backgroundColor: theme.surface,
        borderRadius: 4,
        borderWidth: 1,
        borderColor: theme.border,
    },
    domPrefText: {
        fontSize: 12,
        color: theme.textSecondary,
    },
    input: {
        backgroundColor: theme.surfaceVariant,
        borderWidth: 1,
        borderColor: theme.border,
        borderRadius: 8,
        padding: 12,
        color: theme.text,
        fontSize: 16,
    },
    hintText: {
        fontSize: 12,
        color: theme.textSecondary,
    },
    suggestionsList: {
        gap: 8,
    },
    suggestionCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: theme.surfaceVariant,
        padding: 12,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: theme.border,
    },
    chordBadge: {
        backgroundColor: theme.chipBg,
        paddingVertical: 6,
        paddingHorizontal: 10,
        borderRadius: 6,
        minWidth: 40,
        alignItems: 'center',
        marginRight: 12,
    },
    chordText: {
        fontWeight: '700',
        color: theme.text,
        fontSize: 16,
    },
    suggestionContent: {
        flex: 1,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    suggestionText: {
        fontSize: 15,
        color: theme.text,
    },
    arrowIcon: {
        fontSize: 18,
        color: theme.primary,
        fontWeight: 'bold',
    }
});

export default PentatonicHarmonyMode;
