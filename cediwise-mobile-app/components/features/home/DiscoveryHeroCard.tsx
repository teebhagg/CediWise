import { useAuth } from '@/hooks/useAuth';
import { ButtonText } from '@/components/ButtonText';
import { analytics } from '@/utils/analytics';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { Calculator } from 'lucide-react-native';
import { memo, useCallback, useEffect, useRef } from 'react';
import { Platform, Text, View } from 'react-native';
import { Pressable } from "@/components/PlatformPressable";
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

import { Card } from '../../Card';
import { PrimaryButton } from '../../PrimaryButton';
import { Button as PlatformButton } from '@/components/PlatformButton';

const HERO_CARD_ENTER = FadeInDown.duration(240);

export const DiscoveryHeroCard = memo(function DiscoveryHeroCard() {
  const { user } = useAuth();
  const router = useRouter();
  const reducedMotion = useReducedMotion();
  const didTrackViewRef = useRef(false);

  useEffect(() => {
    if (didTrackViewRef.current) return;
    didTrackViewRef.current = true;
    analytics.personalizationBannerView({ userId: user?.id, placement: 'home' });
  }, [user?.id]);

  const handleVitalsPress = useCallback(async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {
      // ignore
    }
    analytics.personalizationBannerClick({ userId: user?.id, placement: 'home' });
    analytics.vitalsStartFromBanner({ userId: user?.id, placement: 'home' });
    router.push('/vitals?mode=edit');
  }, [router, user?.id]);

  const handleCalculatorPress = useCallback(async () => {
    try {
      await Haptics.selectionAsync();
    } catch {
      // ignore
    }
    router.push('/salary-calculator');
  }, [router]);

  return (
    <Animated.View entering={reducedMotion ? undefined : HERO_CARD_ENTER}>
      <Card>
        <View className="gap-4">
          <Text className="text-white text-lg font-semibold">
            Personalize your budget
          </Text>
          <Text className="text-slate-400 text-sm">
            Get a tailored plan in about 2 minutes. You can continue without this and come back anytime.
          </Text>
          <PrimaryButton
            onPress={handleVitalsPress}
            className="min-h-[48px]"
          >
            <ButtonText className="text-slate-900">Set up profile</ButtonText>
          </PrimaryButton>
          {Platform.OS === 'ios' ? (
            <PlatformButton
              onPress={handleCalculatorPress}
              className="flex-1"
              variant="ghost"
              accessibilityLabel="Open tax and salary calculator"
            >
              <View className="w-full flex-row items-center gap-2 py-2 min-h-[44px]">
                <Calculator size={18} color="#94A3B8" />
                <ButtonText className="text-slate-400 text-sm">Tax & salary calculator</ButtonText>
              </View>
            </PlatformButton>
          ) : (
            <Pressable
              onPress={handleCalculatorPress}
              className="flex-row items-center gap-2 py-2 min-h-[44px]"
              accessibilityRole="button"
              accessibilityLabel="Open tax and salary calculator"
            >
              <Calculator size={18} color="#94A3B8" />
              <ButtonText className="text-slate-400 text-sm">Tax & salary calculator</ButtonText>
            </Pressable>
          )}
        </View>
      </Card>
    </Animated.View>
  );
});
