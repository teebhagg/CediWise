import { CustomBottomSheet } from "@/components/common/CustomBottomSheet";
import { projectStyles } from "@/components/features/moneyProjects/projectStyles";
import { Pressable } from "@/components/PlatformPressable";
import { MODULES } from "@/constants/literacy";
import type { ContentSource } from "@/types/literacy";
import { router } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { Text, View } from "react-native";
import { SourceLink } from "./SourceLink";

type GlossaryDefinitionSheetProps = {
  term: string;
  fullForm?: string;
  definition: string;
  source?: ContentSource;
  /** Modules that teach this term. */
  moduleIds?: string[];
  visible: boolean;
  onClose: () => void;
};

/** What a term means, from a lesson or the glossary. */
export function GlossaryDefinitionSheet({ term, fullForm, definition, source, moduleIds = [], visible, onClose }: GlossaryDefinitionSheetProps) {
  const modules = MODULES.filter((module) => moduleIds.includes(module.id));
  return (
    <CustomBottomSheet title={term} description={fullForm} isOpen={visible} onOpenChange={(open) => { if (!open) onClose(); }}>
      <View style={{ gap: 16 }}>
        <View>
          <Text style={projectStyles.body}>{definition}</Text>
          <SourceLink source={source} />
        </View>
        {modules.length > 0 ? (
          <View>
            <Text style={projectStyles.heading}>Learn more</Text>
            {modules.map((module) => (
              <Pressable
                key={module.id}
                accessibilityRole="button"
                accessibilityLabel={`Open the module ${module.title}`}
                onPress={() => {
                  onClose();
                  router.push(`/literacy/${module.id}`);
                }}
                style={({ pressed }) => [projectStyles.linkRow, { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, opacity: pressed ? 0.7 : 1 }]}
              >
                <Text style={[projectStyles.link, { flex: 1 }]}>{module.title}</Text>
                <ChevronRight size={20} color="#94A3B8" />
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    </CustomBottomSheet>
  );
}
