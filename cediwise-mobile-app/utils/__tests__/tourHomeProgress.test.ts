import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  clearHomeTourProgress,
  hydrateHomeTourProgress,
  isHomeTourDone,
  markHomeTourDone,
} from "../tourHomeProgress";

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
  removeItem: jest.fn(async () => {}),
}));

describe("home tour progress", () => {
  it("is not done until the Home part ends", async () => {
    expect(isHomeTourDone("a", "state_2_personalized")).toBe(false);
    await markHomeTourDone("a", "state_2_personalized");
    expect(isHomeTourDone("a", "state_2_personalized")).toBe(true);
    expect(isHomeTourDone("a", "state_1_unpersonalized")).toBe(false);
    expect(isHomeTourDone("b", "state_2_personalized")).toBe(false);
  });

  it("is forgotten on reset", async () => {
    await markHomeTourDone("c", "state_2_personalized");
    await clearHomeTourProgress("c");
    expect(isHomeTourDone("c", "state_2_personalized")).toBe(false);
  });

  it("is restored from storage after a relaunch", async () => {
    jest.mocked(AsyncStorage.getItem).mockResolvedValue("1");
    await hydrateHomeTourProgress("d");
    expect(isHomeTourDone("d", "state_2_personalized")).toBe(true);
  });
});
