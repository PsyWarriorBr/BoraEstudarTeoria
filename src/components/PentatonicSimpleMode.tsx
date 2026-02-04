import React, { useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Switch, ScrollView } from 'react-native';
import { NOTES } from '../lib/constants';
import { PentatonicType, getPentatonicScale, getPentatonicBlueNote } from '../lib/pentatonic';
import { ThemeColors } from '../lib/theme';
import { useTheme } from '../lib/themeContext';
import PentatonicHelp from './PentatonicHelp';

interface Props {
    rootIndex: number;
    onChangeRoot: (index: number) => void;
    subType: PentatonicType;
    onChangeSubType: (type: PentatonicType) => void;
    pattern: number;
    onChangePattern: (pattern: number) => void;
    showBlueNote: boolean;
    onToggleBlueNote: (val: boolean) => void;
    compact?: boolean;
}

const PentatonicSimpleMode: React.FC<Props> = ({
    rootIndex,
    onChangeRoot,
    subType,
    onChangeSubType,
    pattern,
    onChangePattern,
    showBlueNote,
    onToggleBlueNote,
    compact = false
}) => {
    const { theme } = useTheme();
    const styles = useMemo(() => createStyles(theme, compact), [theme, compact]);

    // --- Logic for Relative Toggle ---
    const handleToggleRelative = () => {
        // Major <-> Minor Relative
        // C Major (0) -> A Minor (9)  (-3 semitones)
        // A Minor (9) -> C Major (0)  (+3 semitones)
        
        if (showBlueNote) {
            onToggleBlueNote(false);
        }

        let newRoot = rootIndex;
        let newType: PentatonicType = subType;

        if (subType === 'major') {
            // Switch to Relative Minor
            newRoot = (rootIndex - 3 + 12) % 12;
            newType = 'minor';
        } else {
            // Switch to Relative Major
            newRoot = (rootIndex + 3) % 12;
            newType = 'major';
        }

        onChangeRoot(newRoot);
        onChangeSubType(newType);
    };

    // --- Info Calculation ---
    const info = useMemo(() => {
        // 1. Formula
        let formula: string[] = [];
        if (subType === 'major') {
            formula = ['1', '2', '3', '5', '6'];
            if (showBlueNote) {
                // Insert b3 (Blue Note) between 2 and 3
                // 1, 2, b3, 3, 5, 6
                formula = ['1', '2', 'b3', '3', '5', '6'];
            }
        } else {
            formula = ['1', 'b3', '4', '5', 'b7'];
            if (showBlueNote) {
                // Insert b5 (Blue Note) between 4 and 5
                // 1, b3, 4, b5, 5, b7
                formula = ['1', 'b3', '4', 'b5', '5', 'b7'];
            }
        }

        // 2. Notes
        const rawIndices = getPentatonicScale(rootIndex, 0, subType);
        let displayIndices = [...rawIndices];

        if (showBlueNote) {
            const blueIndex = getPentatonicBlueNote(rootIndex, subType);
            displayIndices.push(blueIndex);
            // Sort to make it readable
            // We need to sort relative to root to keep scale order? 
            // Or just chromatic?
            // Let's sort based on "distance from root" to keep scale order
            displayIndices.sort((a, b) => {
                const distA = (a - rootIndex + 12) % 12;
                const distB = (b - rootIndex + 12) % 12;
                return distA - distB;
            });
        }
        
        const noteNames = displayIndices.map(idx => NOTES[idx]);

        return { formula, noteNames };
    }, [rootIndex, subType, showBlueNote]);

    const renderControls = () => (
        <View style={styles.controlGrid}>
            {/* Type Toggle */}
            <View style={styles.controlGroup}>
                <Text style={styles.label}>Tipo</Text>
                <View style={styles.toggleGroup}>
                    <TouchableOpacity 
                        style={[styles.toggleBtn, subType === 'major' && styles.toggleBtnActive]}
                        onPress={() => onChangeSubType('major')}
                    >
                        <Text style={[styles.toggleText, subType === 'major' && styles.toggleTextActive]}>Maior</Text>
                    </TouchableOpacity>
                    <TouchableOpacity 
                        style={[styles.toggleBtn, subType === 'minor' && styles.toggleBtnActive]}
                        onPress={() => onChangeSubType('minor')}
                    >
                        <Text style={[styles.toggleText, subType === 'minor' && styles.toggleTextActive]}>Menor</Text>
                    </TouchableOpacity>
                </View>
            </View>

            {/* Blue Note */}
            <View style={styles.controlGroup}>
                <Text style={styles.label}>Blue Note</Text>
                <Switch 
                    value={showBlueNote}
                    onValueChange={onToggleBlueNote}
                    trackColor={{ false: theme.border, true: theme.buttonBg }}
                    thumbColor={"#fff"}
                />
            </View>

            {/* Relative Button */}
            <View style={styles.controlGroup}>
                <Text style={styles.label}>Relativa</Text>
                <TouchableOpacity style={styles.actionBtn} onPress={handleToggleRelative}>
                    <Text style={styles.actionBtnText}>Alternar</Text>
                </TouchableOpacity>
            </View>
        </View>
    );

    const renderPatterns = () => (
        <View style={styles.rowContainer}>
            <Text style={styles.label}>Desenho</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
                {[1, 2, 3, 4, 5].map(p => (
                    <TouchableOpacity 
                        key={p}
                        style={[styles.patternChip, pattern === p && styles.chipActive]}
                        onPress={() => onChangePattern(p)}
                    >
                        <Text style={[styles.chipText, pattern === p && styles.chipTextActive]}>{p}</Text>
                    </TouchableOpacity>
                ))}
            </View>
        </View>
    );

    const renderInfoCard = () => (
        <View style={styles.infoCard}>
            <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Fórmula:</Text>
                <View style={styles.formulaContainer}>
                    {info.formula.map((deg, i) => (
                        <View key={i} style={[
                            styles.degreeBadge, 
                            (deg === 'b3' || deg === 'b5') && showBlueNote && (subType === 'major' ? deg === 'b3' : deg === 'b5') ? styles.blueNoteBadge : null
                        ]}>
                            <Text style={styles.degreeText}>{deg}</Text>
                        </View>
                    ))}
                </View>
            </View>
            <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Notas:</Text>
                <Text style={styles.notesText}>{info.noteNames.join(' - ')}</Text>
            </View>
        </View>
    );

    return (
        <View style={styles.container}>
            {/* Root selector moved to MainScreen top section */}
            {renderControls()}
            {renderPatterns()}
            {renderInfoCard()}
            <PentatonicHelp type={subType} />
        </View>
    );
};

const createStyles = (theme: ThemeColors, compact: boolean) => StyleSheet.create({
    container: {
        gap: 16,
        paddingBottom: 8,
    },
    rowContainer: {
        marginBottom: 4,
    },
    controlGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 16,
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    controlGroup: {
        alignItems: 'flex-start',
        gap: 4,
    },
    label: {
        fontSize: 12,
        color: theme.textSecondary,
        marginBottom: 4,
        fontWeight: '600',
    },
    chip: {
        backgroundColor: theme.chipBg,
        paddingVertical: 6,
        paddingHorizontal: 12,
        borderRadius: 8,
        minWidth: 36,
        alignItems: 'center',
    },
    chipActive: {
        backgroundColor: theme.primary,
    },
    chipText: {
        color: theme.chipText,
        fontSize: 14,
        fontWeight: '500',
    },
    chipTextActive: {
        color: '#fff',
    },
    patternChip: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: theme.chipBg,
        justifyContent: 'center',
        alignItems: 'center',
    },
    toggleGroup: {
        flexDirection: 'row',
        backgroundColor: theme.chipBg,
        borderRadius: 8,
        overflow: 'hidden',
    },
    toggleBtn: {
        paddingVertical: 6,
        paddingHorizontal: 12,
    },
    toggleBtnActive: {
        backgroundColor: theme.primary,
    },
    toggleText: {
        color: theme.chipText,
        fontSize: 13,
    },
    toggleTextActive: {
        color: '#fff',
        fontWeight: '600',
    },
    actionBtn: {
        backgroundColor: theme.surfaceVariant,
        paddingVertical: 6,
        paddingHorizontal: 12,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: theme.border,
    },
    actionBtnText: {
        color: theme.text,
        fontSize: 13,
    },
    infoCard: {
        backgroundColor: theme.surfaceVariant,
        padding: 12,
        borderRadius: 8,
        gap: 8,
        borderWidth: 1,
        borderColor: theme.border,
    },
    infoRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    infoLabel: {
        color: theme.textSecondary,
        fontSize: 13,
        width: 60,
    },
    formulaContainer: {
        flexDirection: 'row',
        gap: 4,
    },
    degreeBadge: {
        backgroundColor: theme.chipBg,
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 4,
    },
    blueNoteBadge: {
        backgroundColor: '#9C27B0', // Purple 500
    },
    degreeText: {
        color: theme.text,
        fontSize: 12,
        fontWeight: '700',
    },
    notesText: {
        color: theme.text,
        fontSize: 14,
        fontWeight: '600',
    }
});

export default PentatonicSimpleMode;
