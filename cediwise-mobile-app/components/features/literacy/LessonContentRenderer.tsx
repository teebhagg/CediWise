import type { LessonContent, LessonSection, StructuredLesson } from "@/types/literacy";
import Markdown from "@ronradtke/react-native-markdown-display";
import React, { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { CalloutCard } from "./sections/CalloutCard";
import { ComparisonCard } from "./sections/ComparisonCard";
import { ContentTable } from "./sections/ContentTable";
import { CtaLinkSection } from "./sections/CtaLinkSection";
import { ExampleCard } from "./sections/ExampleCard";
import { GlossaryTermInline } from "./sections/GlossaryTermInline";
import { LessonText } from "./sections/LessonText";

// ─── Markdown styles (legacy fallback) ────────────────────────────────────────

const markdownStyles = {
  body: { color: "#e2e8f0", fontSize: 16, lineHeight: 26 },
  heading1: {
    color: "#f1f5f9",
    fontSize: 20,
    fontFamily: "Figtree-Bold",
    marginTop: 20,
    marginBottom: 10,
  },
  heading2: {
    color: "#f1f5f9",
    fontSize: 17,
    fontFamily: "Figtree-Bold",
    marginTop: 16,
    marginBottom: 8,
  },
  heading3: {
    color: "#f1f5f9",
    fontSize: 15,
    fontFamily: "Figtree-Bold",
    marginTop: 12,
    marginBottom: 6,
  },
  paragraph: { marginBottom: 12, fontFamily: "Figtree-Regular" },
  list_item: { marginBottom: 4, fontFamily: "Figtree-Regular" },
  strong: { fontFamily: "Figtree-Bold", color: "#f1f5f9" },
  code_inline: {
    backgroundColor: "#334155",
    color: "#94a3b8",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    fontSize: 14,
    fontFamily: "Courier",
  },
  code_block: {
    backgroundColor: "#1e293b",
    color: "#94a3b8",
    padding: 14,
    borderRadius: 8,
    marginVertical: 10,
    fontSize: 14,
    fontFamily: "Courier",
  },
  blockquote: {
    backgroundColor: "rgba(71,85,105,0.2)",
    borderLeftWidth: 0,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginVertical: 6,
  },
  hr: { backgroundColor: "rgba(71,85,105,0.4)", marginVertical: 14 },
  table: { borderWidth: 1, borderColor: "rgba(71,85,105,0.4)", marginVertical: 10 },
  th: { padding: 8 },
  td: { padding: 8, borderTopWidth: 1, borderTopColor: "rgba(71,85,105,0.3)" },
};

// ─── Validation helpers ───────────────────────────────────────────────────────

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isLessonSection(section: unknown): section is LessonSection {
  if (!isRecord(section) || typeof section.type !== "string") return false;

  switch (section.type) {
    case "text":
      return typeof section.content === "string";
    case "heading":
      return (
        typeof section.content === "string" &&
        (section.level === 1 || section.level === 2 || section.level === 3)
      );
    case "divider":
      return true;
    case "callout_stat":
    case "callout_tip":
    case "callout_warning":
    case "callout_law":
      return typeof section.content === "string";
    case "table":
      return (
        isStringArray(section.headers) &&
        Array.isArray(section.rows) &&
        section.rows.every(isStringArray)
      );
    case "example":
      return (
        typeof section.title === "string" &&
        typeof section.content === "string"
      );
    case "comparison":
      return (
        isRecord(section.left) &&
        isRecord(section.right) &&
        typeof section.left.label === "string" &&
        isStringArray(section.left.points) &&
        typeof section.right.label === "string" &&
        isStringArray(section.right.points)
      );
    case "cta_link":
      return (
        typeof section.label === "string" &&
        typeof section.destination === "string"
      );
    case "glossary_term":
      return (
        typeof section.term === "string" &&
        typeof section.definition === "string"
      );
    default:
      return false;
  }
}

function isStructuredLesson(content: unknown): content is StructuredLesson {
  if (!isRecord(content)) return false;
  if (content.schema_version !== "1.0") return false;
  if (!Array.isArray(content.sections)) return false;
  return content.sections.every(isLessonSection);
}

// ─── Section renderer ─────────────────────────────────────────────────────────

function saysExample(section: LessonSection | undefined): boolean {
  return section?.type === "heading" && /example/i.test(section.content);
}

function renderSection(section: LessonSection, index: number, sections: readonly LessonSection[]): React.ReactNode {
  switch (section.type) {
    case "text":
      return (
        <LessonText key={index} style={sectionStyles.text}>
          {section.content}
        </LessonText>
      );

    case "heading": {
      const headingStyle =
        section.level === 1
          ? sectionStyles.h1
          : section.level === 2
            ? sectionStyles.h2
            : sectionStyles.h3;
      return (
        <Text key={index} style={headingStyle}>
          {section.content}
        </Text>
      );
    }

    case "divider":
      return <View key={index} style={sectionStyles.divider} />;

    case "callout_stat":
    case "callout_tip":
    case "callout_warning":
    case "callout_law":
      return <CalloutCard key={index} section={section} />;

    case "table":
      return <ContentTable key={index} section={section} />;

    case "example":
      return <ExampleCard key={index} section={section} labelled={!saysExample(sections[index - 1])} />;

    case "comparison":
      return <ComparisonCard key={index} section={section} />;

    case "cta_link":
      return <CtaLinkSection key={index} section={section} />;

    case "glossary_term":
      return <GlossaryTermInline key={index} section={section} />;

    default:
      return (
        <Text key={index} style={sectionStyles.unknown}>
          Unsupported content block.
        </Text>
      );
  }
}

// ─── Public component ─────────────────────────────────────────────────────────

type LessonContentRendererProps = {
  content: LessonContent | null;
};

function LessonContentRendererInner({ content }: LessonContentRendererProps) {
  if (!content) {
    return (
      <Text style={sectionStyles.empty}>Content not available.</Text>
    );
  }

  // Legacy Markdown string
  if (typeof content === "string") {
    return <Markdown style={markdownStyles}>{content}</Markdown>;
  }

  // Structured JSON lesson
  if (isStructuredLesson(content)) {
    return (
      <View style={sectionStyles.container}>
        {/* The quiz follows with its own space, so a closing line would be a stray one. */}
        {(content.sections.at(-1)?.type === "divider" ? content.sections.slice(0, -1) : content.sections).map(renderSection)}
      </View>
    );
  }

  return (
    <Text style={sectionStyles.empty}>
      Content format error. Please refresh.
    </Text>
  );
}

export const LessonContentRenderer = memo(LessonContentRendererInner);

// ─── Styles ───────────────────────────────────────────────────────────────────

const sectionStyles = StyleSheet.create({
  container: {
    gap: 4,
  },
  text: {
    fontSize: 16,
    lineHeight: 26,
    color: "#e2e8f0",
    fontFamily: "Figtree-Regular",
    marginVertical: 4,
  },
  h1: { marginTop: 28, marginBottom: 6, color: "#F1F5F9", fontFamily: "Figtree-Bold", fontSize: 22, lineHeight: 29 },
  h2: { marginTop: 28, marginBottom: 4, color: "#F1F5F9", fontFamily: "Figtree-Bold", fontSize: 20, lineHeight: 27 },
  h3: { marginTop: 20, marginBottom: 2, color: "#F1F5F9", fontFamily: "Figtree-Bold", fontSize: 17, lineHeight: 24 },
  divider: {
    height: 1,
    backgroundColor: "rgba(148,163,184,0.18)",
    marginVertical: 16,
  },
  empty: {
    fontSize: 15,
    color: "#94a3b8",
    fontFamily: "Figtree-Regular",
    textAlign: "center",
    marginTop: 24,
  },
  unknown: {
    fontSize: 14,
    color: "#94a3b8",
    fontFamily: "Figtree-Regular",
    marginVertical: 4,
  },
});
