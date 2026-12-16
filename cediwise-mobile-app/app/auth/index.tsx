import { BrandGlow } from '@/components/launch/BrandGlow';
import { DoodleBackdrop } from '@/components/launch/DoodleBackdrop';
import PhonenNumberInput from '@/components/common/PhonenNumberInput';
import { Apple } from '@/components/icons/AppleIcon';
import { Google } from '@/components/icons/GoogleIcon';
import { PrimaryButton } from '@/components/PrimaryButton';
import { authTokens } from '@/constants/authTokens';
import { useAppToast } from '@/hooks/useAppToast';
import { useAuth } from '@/hooks/useAuth';
import {
    getStoredAuthData,
    isAppleSignInEnvironmentSupported,
    isLocalEmailOtpEnabled,
    requestOtp,
    signInWithApple,
    signInWithGoogle,
} from '@/utils/auth';
import { routeAfterAuth } from '@/utils/authRouting';
import { log } from '@/utils/logger';
import { router } from 'expo-router';
import { useState } from 'react';
import { Image, KeyboardAvoidingView, Linking as NativeLinking, Platform, ScrollView, StatusBar, Text, View } from 'react-native';
import { Pressable } from "@/components/PlatformPressable";
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AUTH_PROVIDER_LINKING_RELEASED } from '@/utils/authSunset';
import { useAuthSunsetPhase } from '@/hooks/useAuthSunsetPhase';

const LOGO = require('../../assets/images/logo/cediwise-transparent-emerald-logo.png');

/** Staggered entrance; Reanimated skips layout animations when the OS reduce-motion setting is on. */
const enter = (index: number) => FadeInDown.duration(360).delay(60 + index * 70);

export default function AuthLandingScreen() {
    const appleSignInSupported = isAppleSignInEnvironmentSupported();
    const localEmailOtpEnabled = isLocalEmailOtpEnabled();
    const authSunsetPhase = useAuthSunsetPhase();
    const phoneOtpAvailable = authSunsetPhase !== 'otp-retired';
    const [phone, setPhone] = useState('');
    const [error, setError] = useState<string | undefined>();
    const [loading, setLoading] = useState(false);
    const [googleLoading, setGoogleLoading] = useState(false);
    const [appleLoading, setAppleLoading] = useState(false);
    const { showError } = useAppToast();
    const { refreshAuth } = useAuth();

    const onSendCode = async () => {
        setError(undefined);
        const cleaned = phone.replace(/\D/g, '');
        if (cleaned.length < 9) {
            setError('Enter a valid phone number');
            return;
        }
        setLoading(true);
        const result = await requestOtp(phone);
        setLoading(false);
        if (!result.success) {
            showError('Error', result.error);
            return;
        }
        router.push({ pathname: '/auth/otp', params: { phone } });
    };

    const onGoogle = async () => {
        setError(undefined);
        setGoogleLoading(true);
        log.debug('Signing in with Google');
        const result = await signInWithGoogle();
        log.debug('Result: ', result);
        setGoogleLoading(false);
        if (!result.success) {
            showError('Error', result.error);
            return;
        }
        const stored = await getStoredAuthData();
        if (!stored?.user?.id) {
            showError('Error', "We couldn't save your sign-in on this device. Tap to try again.");
            return;
        }
        await refreshAuth();
        await routeAfterAuth(stored);
    };

    const onApple = async () => {
        setError(undefined);
        setAppleLoading(true);
        log.debug('Signing in with Apple');
        const result = await signInWithApple();
        log.debug('Apple result: ', result);
        setAppleLoading(false);
        if (!result.success) {
            showError('Error', result.error);
            return;
        }
        const stored = await getStoredAuthData();
        if (!stored?.user?.id) {
            showError('Error', "We couldn't save your sign-in on this device. Tap to try again.");
            return;
        }
        await refreshAuth();
        await routeAfterAuth(stored);
    };

    const subtitle = !phoneOtpAvailable
        ? `Phone sign-in ended on 1 February 2027. Continue with ${Platform.OS === 'ios' ? 'Google or Apple' : 'Google'} to sign in.`
        : Platform.OS === 'ios'
            ? appleSignInSupported
                ? 'Sign in with your phone number or continue with Google or Apple.'
                : 'Sign in with your phone number or continue with Google (Apple needs a real device).'
            : 'Sign in with your phone number or continue with Google.';

    return (
        <View style={{ flex: 1, backgroundColor: authTokens.background }}>
        <DoodleBackdrop />
        <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1 }}>
            <StatusBar barStyle="light-content" animated={true} />
            <KeyboardAvoidingView
                behavior="padding"
                style={{ flex: 1 }}
                keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 80}
            >
                <ScrollView
                    style={{ flex: 1 }}
                    contentContainerStyle={{
                        flexGrow: 1,
                        justifyContent: 'center',
                        paddingHorizontal: 24,
                        paddingVertical: 32,
                    }}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                >
                    <View style={{ width: '100%', maxWidth: 440, alignSelf: 'center' }}>
                        <Animated.View entering={enter(0)} className="items-center mb-10">
                            <View className="items-center justify-center mb-6" style={{ width: 72, height: 72 }}>
                                <BrandGlow size={136} />
                                <Image
                                    source={LOGO}
                                    resizeMode="contain"
                                    style={{ width: 72, height: 72 }}
                                    accessibilityIgnoresInvertColors
                                    accessible={false}
                                />
                            </View>
                            <Text
                                accessibilityRole="header"
                                className="text-center"
                                style={{
                                    color: authTokens.textPrimary,
                                    fontFamily: 'Figtree-Bold',
                                    fontSize: 30,
                                    lineHeight: 36,
                                    letterSpacing: -0.5,
                                }}
                            >
                                Welcome to <Text style={{ color: authTokens.brand }}>CediWise</Text>
                            </Text>
                            <Text
                                className="text-center mt-3 px-2"
                                style={{
                                    color: authTokens.textMuted,
                                    fontFamily: 'Figtree-Regular',
                                    fontSize: 15,
                                    lineHeight: 22,
                                }}
                            >
                                {subtitle}
                            </Text>
                        </Animated.View>

                        {authSunsetPhase === 'transition' && (
                            <View
                                accessibilityRole="alert"
                                className="mb-5 rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-3"
                            >
                                <Text className="text-amber-100 font-semibold">Phone sign-in ends 1 February 2027</Text>
                                <Text className="mt-1 text-sm leading-5 text-slate-200">
                                    {AUTH_PROVIDER_LINKING_RELEASED
                                        ? `If you use phone sign-in, connect ${Platform.OS === 'ios' ? 'Google or Apple' : 'Google'} in Account security after signing in. This keeps your existing CediWise account and data.`
                                        : 'Phone sign-in is scheduled to end on 1 February 2027. Contact CediWise support for recovery guidance while provider linking is being prepared.'}
                                </Text>
                            </View>
                        )}

                        <Animated.View entering={enter(1)}>
                            {phoneOtpAvailable ? <>
                            <Text
                                className="mb-2"
                                style={{
                                    color: authTokens.textSecondary,
                                    fontFamily: 'Figtree-Medium',
                                    fontSize: 14,
                                }}
                            >
                                Phone number
                            </Text>
                            <PhonenNumberInput
                                phoneNumber={phone}
                                setPhoneNumber={(val) => {
                                    setPhone(val);
                                    if (error) setError(undefined);
                                }}
                                error={error}
                            />
                            <PrimaryButton
                                loading={loading}
                                onPress={onSendCode}
                                className="mt-4"
                                accessibilityLabel="Continue with phone"
                                accessibilityHint="Sends a one-time code to your phone number"
                            >
                                Continue with phone
                            </PrimaryButton>
                            </> : (
                                <View className="mb-5 rounded-2xl border border-slate-700 bg-slate-900/60 px-4 py-3">
                                    <Text className="text-white font-semibold">Phone sign-in is no longer available</Text>
                                    <Text className="mt-1 text-sm leading-5 text-slate-300">
                                        Use a {Platform.OS === 'ios' ? 'Google or Apple' : 'Google'} account already connected to CediWise. If you can’t access one, contact support.
                                    </Text>
                                    <Pressable
                                        onPress={() => { void NativeLinking.openURL('mailto:joshua.ansah@cediwise.app?subject=CediWise%20account%20recovery').catch(() => undefined); }}
                                        accessibilityRole="link"
                                        accessibilityLabel="Email CediWise support about account recovery"
                                        hitSlop={12}
                                        className="self-start min-h-[44px] px-2 py-2"
                                    >
                                        <Text className="text-emerald-300 font-semibold">Contact support: joshua.ansah@cediwise.app</Text>
                                    </Pressable>
                                </View>
                            )}

                            {localEmailOtpEnabled && (
                                <PrimaryButton
                                    onPress={() => router.push('/auth/dev-email-otp')}
                                    style={{ backgroundColor: '#0f172a' }}
                                    className="mt-3 border border-emerald-500/40"
                                    accessibilityLabel="Use local development email code"
                                >
                                    <Text className="text-white font-semibold text-base">
                                        Use local email code (dev)
                                    </Text>
                                </PrimaryButton>
                            )}
                        </Animated.View>

                        <Animated.View entering={enter(2)}>
                            <View
                                className="flex-row items-center my-7"
                                accessible={false}
                                importantForAccessibility="no-hide-descendants"
                                accessibilityElementsHidden
                            >
                                <View className="flex-1 h-px" style={{ backgroundColor: authTokens.divider }} />
                                <Text
                                    className="mx-4"
                                    style={{
                                        color: authTokens.textMuted,
                                        fontFamily: 'Figtree-Medium',
                                        fontSize: 12,
                                        letterSpacing: 0.4,
                                    }}
                                >
                                    or continue with
                                </Text>
                                <View className="flex-1 h-px" style={{ backgroundColor: authTokens.divider }} />
                            </View>

                            <PrimaryButton
                                loading={googleLoading}
                                onPress={onGoogle}
                                style={{ backgroundColor: '#FFFFFF' }}
                                accessibilityLabel="Continue with Google"
                            >
                                <View className="flex-row items-center justify-center gap-3">
                                    <Google.Color size={22} />
                                    <Text className="text-slate-900 font-semibold text-base">Continue with Google</Text>
                                </View>
                            </PrimaryButton>

                            {Platform.OS === 'ios' && (
                                <View className="mt-3">
                                    <PrimaryButton
                                        loading={appleLoading}
                                        onPress={onApple}
                                        disabled={!appleSignInSupported}
                                        style={{ backgroundColor: '#000000' }}
                                        className="border border-white/30"
                                        activityIndicatorColor="#FFFFFF"
                                        accessibilityLabel="Continue with Apple"
                                    >
                                        <View className="flex-row items-center justify-center gap-3">
                                            <Apple.Logo
                                                size={22}
                                                color={appleSignInSupported ? '#FFFFFF' : '#94a3b8'}
                                            />
                                            <Text
                                                className={`font-semibold text-base ${appleSignInSupported ? 'text-white' : 'text-slate-400'}`}
                                            >
                                                Continue with Apple
                                            </Text>
                                        </View>
                                    </PrimaryButton>
                                    {!appleSignInSupported && (
                                        <Text className="text-xs text-slate-400 text-center mt-2 px-1">
                                            Apple sign-in doesn’t work in the Simulator. Run on an iPhone or iPad to
                                            use it.
                                        </Text>
                                    )}
                                </View>
                            )}
                        </Animated.View>

                        <Animated.View entering={enter(3)} className="items-center mt-8">
                            <Text
                                className="text-center"
                                style={{ color: authTokens.textMuted, fontFamily: 'Figtree-Regular', fontSize: 12 }}
                            >
                                By continuing, you agree to our
                            </Text>
                            <View className="flex-row items-center">
                                <LegalLink label="Terms of Service" onPress={() => router.push('/terms')} />
                                <Text style={{ color: authTokens.textMuted, fontSize: 12 }}>and</Text>
                                <LegalLink label="Privacy Policy" onPress={() => router.push('/privacy')} />
                            </View>
                        </Animated.View>
                    </View>
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
        </View>
    );
}

function LegalLink({ label, onPress }: { label: string; onPress: () => void }) {
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="link"
            accessibilityLabel={label}
            hitSlop={{ top: 6, bottom: 6 }}
            className="px-2 justify-center"
            style={{ minHeight: 44 }}
        >
            <Text style={{ color: authTokens.textSecondary, fontFamily: 'Figtree-Medium', fontSize: 12 }}>
                {label}
            </Text>
        </Pressable>
    );
}
