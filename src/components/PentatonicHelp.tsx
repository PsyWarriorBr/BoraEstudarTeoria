import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../lib/themeContext';
import { ThemeColors } from '../lib/theme';
import { PentatonicType } from '../lib/pentatonic';

interface Props {
  type: PentatonicType;
}

export default function PentatonicHelp({ type }: Props) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const content = type === 'major' ? {
    formula: '1, 2, 3, 5, 6',
    explanation: 'É a escala maior sem o 4º e o 7º grau.',
    example: 'Do – Re – Mi – Sol – La'
  } : {
    formula: '1, ♭3, 4, 5, ♭7',
    explanation: 'É a pentatônica mais usada em rock/blues. Soa “menor” por causa da terça menor (♭3).',
    example: 'Do – Mib – Fa – Sol – Sib'
  };

  return (
    <View style={styles.container}>
      <Text style={styles.headerTitle}>📌 Entenda a pentatônica</Text>
      
      <View style={styles.contentRow}>
        <Text style={styles.label}>Fórmula (graus):</Text>
        <Text style={styles.value}>{content.formula}</Text>
      </View>
      
      <View style={styles.divider} />
      
      <Text style={styles.explanation}>
        “{content.explanation}”
      </Text>
      
      <View style={[styles.contentRow, { marginTop: 8 }]}>
        <Text style={styles.label}>Exemplo em Do:</Text>
        <Text style={styles.exampleText}>{content.example}</Text>
      </View>
    </View>
  );
}

const createStyles = (theme: ThemeColors) => StyleSheet.create({
  container: {
    backgroundColor: theme.chipBg, // Slightly different from card bg for contrast
    borderRadius: 12,
    padding: 12,
    // marginTop: 16, // Removed to allow parent to control spacing
    borderWidth: 1,
    borderColor: theme.border,
    borderLeftWidth: 4, // Stylish left accent
    borderLeftColor: theme.buttonBg,
  },
  headerTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: theme.text,
    marginBottom: 12,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.textSecondary,
  },
  value: {
    fontSize: 14,
    fontWeight: 'bold',
    color: theme.text,
    backgroundColor: theme.background,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: 'hidden',
  },
  divider: {
    height: 1,
    backgroundColor: theme.border,
    marginVertical: 10,
    opacity: 0.5,
  },
  explanation: {
    fontSize: 14,
    color: theme.text,
    fontStyle: 'italic',
    lineHeight: 20,
    marginBottom: 4,
  },
  exampleText: {
    fontSize: 13,
    color: theme.success, // Use a color to make it pop, or theme.text
    fontWeight: '600',
  }
});
