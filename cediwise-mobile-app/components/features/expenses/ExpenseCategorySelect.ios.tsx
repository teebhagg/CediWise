import { Host, HStack, Image, Menu, Section, Spacer, Text, Toggle, VStack } from "@expo/ui/swift-ui";
import {
  accessibilityLabel,
  background,
  buttonStyle,
  contentShape,
  font,
  foregroundColor,
  frame,
  lineLimit,
  menuOrder,
  padding,
  shapes,
} from "@expo/ui/swift-ui/modifiers";

import { CATEGORY_SYMBOLS } from "@/constants/categorySymbols";

import {
  describeRemaining,
  describeSelection,
  groupCategoryChoices,
  type ExpenseCategorySelectProps,
} from "./ExpenseCategorySelect.shared";

const FIELD_HEIGHT = 64;
const FIELD_SHAPE = shapes.roundedRectangle({ cornerRadius: 18 });

/** Native iOS pull-down menu: system icons, checkmark and section headings. */
export function ExpenseCategorySelect({ choices, value, onSelect }: ExpenseCategorySelectProps) {
  const selected = choices.find((choice) => choice.id === value);
  const over = (selected?.remaining ?? 0) < 0;

  return (
    <Host style={{ width: "100%", height: FIELD_HEIGHT }} colorScheme="dark">
      <Menu
        label={
          <HStack
            spacing={12}
            modifiers={[
              padding({ horizontal: 16 }),
              frame({ maxWidth: 10000, height: FIELD_HEIGHT }),
              background("#1E222E", FIELD_SHAPE),
              contentShape(FIELD_SHAPE),
            ]}
          >
            <Image
              systemName={selected ? CATEGORY_SYMBOLS[selected.icon] : "square.grid.2x2.fill"}
              size={20}
              color="#34D399"
              modifiers={[frame({ width: 28 })]}
            />
            <VStack alignment="leading" spacing={2}>
              <Text
                modifiers={[
                  font({ size: 16, weight: "medium" }),
                  foregroundColor(selected ? "#F1F5F9" : "#94A3B8"),
                  lineLimit(1),
                ]}
              >
                {selected?.name ?? "Choose a category"}
              </Text>
              {selected ? (
                <Text
                  modifiers={[
                    font({ size: 13 }),
                    foregroundColor(over ? "#F87171" : "#94A3B8"),
                    lineLimit(1),
                  ]}
                >
                  {describeSelection(selected)}
                </Text>
              ) : null}
            </VStack>
            <Spacer />
            <Image systemName="chevron.up.chevron.down" size={13} color="#94A3B8" />
          </HStack>
        }
        modifiers={[
          buttonStyle("plain"),
          // Keep groups in this order even when the menu opens upwards.
          menuOrder("fixed"),
          accessibilityLabel(
            selected ? `Category, ${selected.name}` : "Choose a category",
          ),
        ]}
      >
        {groupCategoryChoices(choices).map((group) => (
          <Section key={group.title} title={group.title}>
            {group.choices.map((choice) => {
              const remaining = describeRemaining(choice.remaining);
              return (
                <Toggle
                  key={choice.id}
                  isOn={choice.id === value}
                  // Choosing the current category again keeps it chosen.
                  onIsOnChange={() => onSelect(choice.id)}
                >
                  <Image systemName={CATEGORY_SYMBOLS[choice.icon]} />
                  <Text>{choice.name}</Text>
                  {remaining ? <Text>{remaining}</Text> : null}
                </Toggle>
              );
            })}
          </Section>
        ))}
      </Menu>
    </Host>
  );
}
