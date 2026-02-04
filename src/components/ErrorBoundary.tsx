import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("Uncaught error:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.container}>
          <ScrollView contentContainerStyle={styles.scroll}>
            <Text style={styles.title}>Something went wrong</Text>
            <Text style={styles.message}>The application encountered an error:</Text>
            <View style={styles.box}>
              <Text style={styles.error}>{this.state.error?.toString()}</Text>
            </View>
            <Text style={styles.hint}>Check the console for more details.</Text>
          </ScrollView>
        </View>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8d7da',
  },
  scroll: {
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '100%',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 10,
    color: '#721c24',
  },
  message: {
    fontSize: 16,
    marginBottom: 20,
    color: '#721c24',
  },
  box: {
    backgroundColor: '#fff',
    padding: 15,
    borderRadius: 8,
    width: '100%',
    maxWidth: 600,
    borderWidth: 1,
    borderColor: '#f5c6cb',
  },
  error: {
    fontSize: 14,
    color: '#333',
    fontFamily: 'monospace',
  },
  hint: {
    marginTop: 20,
    fontSize: 14,
    color: '#666',
  },
});
