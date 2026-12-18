import { paystackPayerEmail } from "../paystack";

test("uses a deliverable email, otherwise a per-user address", () => {
  expect(paystackPayerEmail(" ama@example.com ", "u1")).toBe("ama@example.com");
  for (const bad of [undefined, "", "ama", "ama@host", "qa@cediwise.test"]) {
    expect(paystackPayerEmail(bad, "u1")).toBe("user-u1@cediwise.app");
  }
});
