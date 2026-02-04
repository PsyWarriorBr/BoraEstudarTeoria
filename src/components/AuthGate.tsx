import React from 'react';
import { View, ActivityIndicator, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../lib/themeContext';
import AuthScreen from '../screens/AuthScreen';

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const { user, loading, signOut } = useAuth();
  const { theme } = useTheme();

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background || '#ffffff' }]}>
        <ActivityIndicator size="large" color={theme.primary || '#0000ff'} />
        <Text style={{ marginTop: 20, color: theme.text || '#000000' }}>Carregando...</Text>
      </View>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  // Logged in
  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      {/* Header Bar for User Info */}
      <View style={[styles.header, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Text style={[styles.userText, { color: theme.text }]}>
          👤 <Text style={{ fontWeight: 'bold' }}>{user.email?.split('@')[0]}</Text>
        </Text>
        <TouchableOpacity onPress={signOut} style={[styles.logoutBtn, { backgroundColor: theme.buttonStopBg || theme.error }]}>
          <Text style={styles.logoutText}>Sair</Text>
        </TouchableOpacity>
      </View>
      
      <View style={{ flex: 1 }}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  userText: {
    fontSize: 14,
  },
  logoutBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  logoutText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
});
