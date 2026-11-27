import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

export default function RootLayout() {
  return (
    <>
      <StatusBar style="dark" />
      <Stack>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="entry" options={{ title: '', headerBackTitle: 'Back' }} />
        <Stack.Screen name="credits" options={{ title: 'Credits', headerBackTitle: 'Settings' }} />
        <Stack.Screen name="anki-settings" options={{ title: 'Anki', headerBackTitle: 'Settings' }} />
      </Stack>
    </>
  );
}
