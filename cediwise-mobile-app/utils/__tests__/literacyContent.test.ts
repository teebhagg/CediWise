jest.mock("@/utils/supabase", () => ({ supabase: null }));

import AsyncStorage from "@react-native-async-storage/async-storage";
import { GLOSSARY } from "@/constants/glossary";
import { LESSON_QUIZZES } from "@/constants/quizzes";
import { LITERACY_CONTENT_CACHE_KEY, loadPublishedLiteracyContent } from "../literacyContent";

describe("published literacy content cache", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it("keeps bundled quizzes and glossary usable when Supabase is unavailable", async () => {
    const content = await loadPublishedLiteracyContent();
    expect(content.quizzes).toEqual(LESSON_QUIZZES);
    expect(content.glossary).toEqual(GLOSSARY);
  });

  it("uses a valid cached quiz revision and adds cached glossary terms over bundled content", async () => {
    await AsyncStorage.setItem(LITERACY_CONTENT_CACHE_KEY, JSON.stringify({
      version: 1,
      fetched_at: "2026-11-28T12:00:00.000Z",
      quizzes: [{
        lesson_id: "mod01-budgeting-01",
        version: "2.0.0",
        questions: [{
          id: "remote-q1",
          question: "Remote question?",
          options: ["One", "Two"],
          correctIndex: 1,
          explanation: "Remote explanation.",
        }],
      }],
      glossary: [{
        id: "gls_remote_fixture",
        term: "Remote fixture",
        definition: "Published for local offline testing.",
        tags: ["remote", "fixture"],
      }],
    }));

    const content = await loadPublishedLiteracyContent();
    expect(content.quizVersions["mod01-budgeting-01"]).toBe("2.0.0");
    expect(content.quizzes["mod01-budgeting-01"][0].id).toBe("remote-q1");
    expect(content.glossary.some((term) => term.id === "gls_remote_fixture")).toBe(true);
    expect(content.glossary.some((term) => term.id === GLOSSARY[0].id)).toBe(true);
  });

  it("ignores malformed cached quiz data and keeps the bundled version", async () => {
    const lessonId = "mod01-budgeting-01";
    await AsyncStorage.setItem(LITERACY_CONTENT_CACHE_KEY, JSON.stringify({
      version: 1,
      quizzes: [{ lesson_id: lessonId, version: "9.0.0", questions: [{ id: "bad", options: [] }] }],
      glossary: [],
    }));

    const content = await loadPublishedLiteracyContent();
    expect(content.quizVersions[lessonId]).toBeUndefined();
    expect(content.quizzes[lessonId]).toEqual(LESSON_QUIZZES[lessonId]);
  });
});
