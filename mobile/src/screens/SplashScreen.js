import React, { useEffect } from 'react';
import { View, Text, StyleSheet, Image } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors } from '../theme/colors';

const SplashScreen = ({ navigation }) => {
  useEffect(() => {
    const timer = setTimeout(() => {
      navigation.replace('Onboarding');
    }, 1800);
    return () => clearTimeout(timer);
  }, [navigation]);

  return (
    <LinearGradient colors={['#10241c', '#10241c']} style={styles.container}>
      <Image source={require('../../assets/icon.png')} style={styles.logoImage} />
      <Text style={styles.title}>Knektpay</Text>
      <Text style={styles.subtitle}>Pay your BYU-Pathway fees in cedis or naira</Text>

      <View style={styles.flagStrip}>
        <Text style={styles.flag}>🇬🇭</Text>
        <Text style={styles.flag}>🇳🇬</Text>
      </View>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.bg,
  },
  logoPill: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.accentIndigo,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
    shadowColor: colors.accentPurple,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 12,
  },
  logoImage: {
    width: 88,
    height: 88,
    borderRadius: 22,
    marginBottom: 20,
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
    color: colors.textMain,
    letterSpacing: 1,
  },
  subtitle: {
    fontSize: 14,
    color: colors.textMuted,
    marginTop: 8,
  },
  flagStrip: {
    flexDirection: 'row',
    marginTop: 40,
    gap: 10,
  },
  flag: {
    fontSize: 22,
  },
});

export default SplashScreen;
