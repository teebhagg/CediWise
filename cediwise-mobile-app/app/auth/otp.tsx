import { BackButton } from '@/components/BackButton';
import { Card } from '@/components/Card';
import { PrimaryButton } from '@/components/PrimaryButton';
import { useAuth } from '@/hooks/useAuth';
import { requestOtp, verifyOtp } from '@/utils/auth';
import { routeAfterAuth } from '@/utils/authRouting';
import { useAuthSunsetPhase } from '@/hooks/useAuthSunsetPhase';
import { maskOtpPhone, otpResendError, otpVerifyError } from '@/utils/otpPresentation';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { InputOTP, REGEXP_ONLY_DIGITS } from 'heroui-native';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Linking as NativeLinking, Platform, ScrollView, Text, View } from 'react-native';
import { Pressable } from "@/components/PlatformPressable";
import { SafeAreaView } from 'react-native-safe-area-context';

const RESEND_COOLDOWN_SEC = 60;

export default function OtpScreen() {
  const params = useLocalSearchParams<{ phone?: string }>();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [countdown, setCountdown] = useState(RESEND_COOLDOWN_SEC);
  const { refreshAuth } = useAuth();
  const phoneOtpRetired = useAuthSunsetPhase() === 'otp-retired';

  useEffect(() => {
    if (countdown <= 0) return;
    const id = setInterval(() => setCountdown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(id);
  }, [countdown]);

  if (phoneOtpRetired) {
    return (
      <SafeAreaView className="flex-1 bg-black px-5 justify-center">
        <Card className="gap-4">
          <Text accessibilityRole="header" className="text-white text-xl font-bold">Phone sign-in has ended</Text>
          <Text className="text-slate-300 text-sm leading-6">
            Phone sign-in ended on 1 February 2027. Return to sign in with {Platform.OS === 'ios' ? 'Google or Apple' : 'Google'}, or contact support if you cannot access your account.
          </Text>
          <PrimaryButton onPress={() => router.replace('/auth')} accessibilityLabel={`Return to ${Platform.OS === 'ios' ? 'Google and Apple' : 'Google'} sign-in`}>
            Continue to sign-in options
          </PrimaryButton>
          <Pressable
            onPress={() => { void NativeLinking.openURL('mailto:joshua.ansah@cediwise.app?subject=CediWise%20account%20recovery').catch(() => undefined); }}
            accessibilityRole="link"
            accessibilityLabel="Email CediWise support about account recovery"
            className="self-center py-2"
          >
            <Text className="text-emerald-300 font-semibold">Contact support: joshua.ansah@cediwise.app</Text>
          </Pressable>
        </Card>
      </SafeAreaView>
    );
  }

  const onVerify = async () => {
    if (loading || resendLoading) return;
    setError(undefined);
    if (!params.phone) {
      setError(otpVerifyError());
      return;
    }
    if (code.length < 6) {
      setError('Enter all 6 digits');
      return;
    }
    setLoading(true);
    const result = await verifyOtp(params.phone, code);
    setLoading(false);
    if (!result.success) {
      setError(otpVerifyError());
      return;
    }
    const stored = result.stored;
    if (!stored?.user?.id) {
      setError("We couldn't save your sign-in on this device. Tap to try again.");
      return;
    }
    await refreshAuth();
    await routeAfterAuth(stored);
  };

  const onResend = async () => {
    if (!params.phone || countdown > 0 || resendLoading || loading) return;
    setError(undefined);
    setResendLoading(true);
    const result = await requestOtp(params.phone);
    setResendLoading(false);
    if (result.success) {
      setCountdown(RESEND_COOLDOWN_SEC);
      setCode('');
    } else {
      setError(otpResendError());
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: 'black' }} className="flex-1 bg-background">
      {Platform.OS === "ios" ? <Stack.Screen options={{ title: "Verify phone number", headerLargeTitle: false, headerBackButtonDisplayMode: "minimal", headerShown: true }} /> : null}
      <KeyboardAvoidingView
        behavior="padding"
        style={{ flex: 1 }}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 80}
      >
        {Platform.OS === 'ios' ? <View style={{ height: 64 }} /> : (
          <View className="mb-4">
            <BackButton />
          </View>
        )}
        <ScrollView
          className="flex-1 px-5"
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
          scrollEnabled
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >

          <Card className="space-y-4">
            {Platform.OS !== 'ios' ? <Text className="text-white text-2xl font-bold mb-1">Enter your code</Text> : null}
            <Text className="text-muted-foreground mb-4 text-sm">
              We sent a one-time code to {maskOtpPhone(params.phone)}. If it doesn’t work, request another.
            </Text>

            <InputOTP
              maxLength={6}
              value={code}
              onChange={setCode}
              isInvalid={!!error}
              pattern={REGEXP_ONLY_DIGITS}
              inputMode="numeric"
              variant="secondary"
              placeholderTextColor="rgba(148, 163, 184, 0.5)"
              placeholderTextClassName="text-slate-400"
              className="mb-3 py-5"
            >
              <InputOTP.Group className="flex-row justify-center">
                <InputOTP.Slot index={0} className="w-11 h-14 rounded-[20px]" />
                <InputOTP.Slot index={1} className="w-11 h-14 rounded-[20px]" />
                <InputOTP.Slot index={2} className="w-11 h-14 rounded-[20px]" />
                <InputOTP.Separator className="h-1 w-2 rounded-full bg-slate-500/50 self-center" />
                <InputOTP.Slot index={3} className="w-11 h-14 rounded-[20px]" />
                <InputOTP.Slot index={4} className="w-11 h-14 rounded-[20px]" />
                <InputOTP.Slot index={5} className="w-11 h-14 rounded-[20px]" />
              </InputOTP.Group>
            </InputOTP>

            {error ? (
              <Text accessibilityRole="alert" className="text-red-400 text-xs mb-2">{error}</Text>
            ) : null}

            <PrimaryButton loading={loading} disabled={resendLoading} onPress={onVerify}>
              Verify code
            </PrimaryButton>

            <View className="pt-5 items-center">
              {countdown > 0 ? (
                <Text className="text-slate-400 text-sm">
                  Resend code in <Text className="text-emerald-500 font-semibold">{countdown}s</Text>
                </Text>
              ) : (
                <Pressable
                  onPress={onResend}
                  disabled={resendLoading || loading}
                  style={({ pressed }) => ({ opacity: pressed || resendLoading || loading ? 0.7 : 1 })}
                >
                  <Text className="text-emerald-500 text-sm font-medium">
                    {resendLoading ? 'Sending…' : 'Resend code'}
                  </Text>
                </Pressable>
              )}
            </View>
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}


