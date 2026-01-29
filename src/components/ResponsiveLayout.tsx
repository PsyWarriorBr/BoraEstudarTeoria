import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, LayoutAnimation, Platform, UIManager } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemeColors } from '../lib/theme';

if (
  Platform.OS === 'android' &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

interface AccordionItemProps {
  title: string;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  theme: ThemeColors;
}

export function AccordionItem({ title, isOpen, onToggle, children, theme }: AccordionItemProps) {
  return (
    <View style={[styles.accordionItem, { borderColor: theme.border, backgroundColor: theme.card }]}>
      <TouchableOpacity 
        style={[styles.accordionHeader]} 
        onPress={() => {
            // Simple animation
            LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
            onToggle();
        }}
        activeOpacity={0.7}
      >
        <Text style={[styles.accordionTitle, { color: theme.textSecondary }]}>{title}</Text>
        <Ionicons 
          name={isOpen ? "chevron-up" : "chevron-down"} 
          size={20} 
          color={theme.textSecondary} 
        />
      </TouchableOpacity>
      {isOpen && (
        <View style={styles.accordionContent}>
          {children}
        </View>
      )}
    </View>
  );
}

interface TabControlProps {
  tabs: { key: string; label: string; icon?: keyof typeof Ionicons.glyphMap }[];
  activeTab: string;
  onTabChange: (key: string) => void;
  children: React.ReactNode; // Should render content based on activeTab
  theme: ThemeColors;
}

export function TabControl({ tabs, activeTab, onTabChange, children, theme }: TabControlProps) {
    return (
        <View style={[styles.tabContainer, { borderColor: theme.border }]}>
            <View style={[styles.tabBar, { borderBottomColor: theme.border }]}>
                {tabs.map(tab => (
                    <TouchableOpacity
                        key={tab.key}
                        style={[
                            styles.tabItem,
                            activeTab === tab.key && { borderBottomColor: theme.primary, borderBottomWidth: 2 }
                        ]}
                        onPress={() => onTabChange(tab.key)}
                    >
                         {tab.icon && (
                            <Ionicons 
                                name={tab.icon} 
                                size={16} 
                                color={activeTab === tab.key ? theme.primary : theme.textSecondary} 
                                style={{marginRight: 6}}
                            />
                        )}
                        <Text style={[
                            styles.tabText,
                            { color: activeTab === tab.key ? theme.primary : theme.textSecondary },
                            activeTab === tab.key && { fontWeight: 'bold' }
                        ]}>
                            {tab.label}
                        </Text>
                    </TouchableOpacity>
                ))}
            </View>
            <View style={styles.tabContent}>
                {children}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
  accordionItem: {
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
    overflow: 'hidden',
  },
  accordionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  accordionTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  accordionContent: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    paddingTop: 0,
  },
  tabContainer: {
    flex: 1,
    flexDirection: 'column',
  },
  tabBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    paddingHorizontal: 8,
  },
  tabItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginRight: 8,
  },
  tabText: {
    fontSize: 14,
  },
  tabContent: {
    flex: 1,
    padding: 12,
  },
});
