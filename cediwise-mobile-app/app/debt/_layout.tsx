import { Stack } from 'expo-router';

export default function DebtLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: '#000000' },
      }}
    >
      <Stack.Screen
        name="ai-chat"
        options={{
          animation: 'default',
          gestureEnabled: true,
          contentStyle: { backgroundColor: '#000000' },
        }}
      />
    </Stack>
  );
}
