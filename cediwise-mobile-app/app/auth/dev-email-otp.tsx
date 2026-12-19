import { BackButton } from '@/components/BackButton';
import { Card } from '@/components/Card';
import { PrimaryButton } from '@/components/PrimaryButton';
import { useAuth } from '@/hooks/useAuth';
import {
  isLocalEmailOtpEnabled,
  requestLocalEmailOtp,
  verifyLocalEmailOtp,
} from '@/utils/auth';
import { routeAfterAuth } from '@/utils/authRouting';
import { Stack, router } from 'expo-router';
import { InputOTP, REGEXP_ONLY_DIGITS } from 'heroui-native';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { Pressable } from "@/components/PlatformPressable";
import { SafeAreaView } from 'react-native-safe-area-context';

const OTP_LENGTH = 6;
const RESEND_COOLDOWN_SEC = 60;

export default function DevEmailOtpScreen() {
  const enabled = isLocalEmailOtpEnabled();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeRequested, setCodeRequested] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const { refreshAuth } = useAuth();

  useEffect(() => {
    if (!enabled) router.replace('/auth');
  }, [enabled]);

  useEffect(() => {
    if (countdown <= 0) return;
    const id = setInterval(() => setCountdown((current) => Math.max(0, current - 1)), 1000);
    return () => clearInterval(id);
  }, [countdown]);

  const normalizedEmail = email.trim().toLowerCase();

  const sendCode = async (isResend = false) => {
    setError(undefined);
    if (!normalizedEmail) {
      setError('Enter an email address');
      return;
    }

    if (isResend) setResendLoading(true);
    else setLoading(true);

    const result = await requestLocalEmailOtp(normalizedEmail);

    if (isResend) setResendLoading(false);
    else setLoading(false);

    if (!result.success) {
      setError(result.error ?? 'Unable to send the sign-in code');
      return;
    }

    setCodeRequested(true);
    setCode('');
    setCountdown(RESEND_COOLDOWN_SEC);
  };

  const onVerify = async () => {
    setError(undefined);
    if (code.length !== OTP_LENGTH) {
      setError(`Enter all ${OTP_LENGTH} digits`);
      return;
    }

    setLoading(true);
    const result = await verifyLocalEmailOtp(normalizedEmail, code);
    setLoading(false);

    if (!result.success) {
      setError(result.error ?? 'Unable to verify the sign-in code');
      return;
    }

    if (!result.stored?.user?.id) {
      setError("We couldn't save your sign-in on this device. Tap to try again.");
      return;
    }

    await refreshAuth();
    await routeAfterAuth(result.stored);
  };

  if (!enabled) return null;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: 'black' }} className="flex-1 bg-background">
      {Platform.OS === "ios" ? <Stack.Screen options={{ title: "Development email sign-in", headerLargeTitle: false, headerBackButtonDisplayMode: "minimal", headerShown: true }} /> : null}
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
          className="px-5 py-4 bg-background"
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          <Card className="space-y-4">
            {Platform.OS !== 'ios' ? <Text className="text-white text-2xl font-bold mb-1">Local email code</Text> : null}
            <Text className="text-muted-foreground mb-4 text-sm">
              Development only. The code is captured by CediWise’s local Supabase inbox; it is not sent to a real mailbox.
            </Text>

            {!codeRequested ? (
              <>
                <Text className="text-white text-sm mb-2">Email address</Text>
                <TextInput
                  accessibilityLabel="Development email address"
                  autoCapitalize="none"
                  autoComplete="email"
                  autoCorrect={false}
                  editable={!loading}
                  keyboardType="email-address"
                  onChangeText={(value) => {
                    setEmail(value);
                    if (error) setError(undefined);
                  }}
                  placeholder="cediwise-dev@example.test"
                  placeholderTextColor="#94a3b8"
                  returnKeyType="go"
                  style={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: 16,
                    borderWidth: 1,
                    color: '#ffffff',
                    height: 56,
                    paddingHorizontal: 16,
                  }}
                  textContentType="emailAddress"
                  value={email}
                  onSubmitEditing={() => void sendCode()}
                />
                <PrimaryButton loading={loading} onPress={() => void sendCode()} className="mt-4">
                  Send local code
                </PrimaryButton>
              </>
            ) : (
              <>
                <Text className="text-muted-foreground text-sm mb-2">
                  Enter the {OTP_LENGTH}-digit code for {normalizedEmail}. Open the local inbox at http://127.0.0.1:54324.
                </Text>
                <InputOTP
                  maxLength={OTP_LENGTH}
                  value={code}
                  onChange={(value) => {
                    setCode(value);
                    if (error) setError(undefined);
                  }}
                  isInvalid={!!error}
                  pattern={REGEXP_ONLY_DIGITS}
                  inputMode="numeric"
                  variant="secondary"
                  placeholderTextColor="rgba(148, 163, 184, 0.5)"
                  placeholderTextClassName="text-slate-400"
                  className="mb-3 py-5"
                >
                  <InputOTP.Group className="flex-row justify-center">
                    {Array.from({ length: OTP_LENGTH }, (_, index) => (
                      <InputOTP.Slot
                        key={index}
                        index={index}
                        className="w-11 h-14 rounded-[20px]"
                      />
                    ))}
                  </InputOTP.Group>
                </InputOTP>
                <PrimaryButton loading={loading} onPress={() => void onVerify()}>
                  Verify code
                </PrimaryButton>
                <View className="pt-4 items-center">
                  {countdown > 0 ? (
                    <Text className="text-slate-400 text-sm">
                      Resend code in <Text className="text-emerald-500 font-semibold">{countdown}s</Text>
                    </Text>
                  ) : (
                    <Pressable
                      onPress={() => void sendCode(true)}
                      disabled={resendLoading}
                      style={({ pressed }) => ({ opacity: pressed || resendLoading ? 0.7 : 1 })}
                    >
                      <Text className="text-emerald-500 text-sm font-medium">
                        {resendLoading ? 'Sending…' : 'Resend code'}
                      </Text>
                    </Pressable>
                  )}
                </View>
                <Pressable
                  onPress={() => {
                    setCodeRequested(false);
                    setCode('');
                    setError(undefined);
                  }}
                  className="items-center pt-3"
                  accessibilityRole="button"
                  accessibilityLabel="Change development email address"
                >
                  <Text className="text-slate-400 text-sm">Change email address</Text>
                </Pressable>
              </>
            )}

            {error ? (
              <Text accessibilityRole="alert" className="text-red-400 text-xs mt-2">
                {error}
              </Text>
            ) : null}
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
