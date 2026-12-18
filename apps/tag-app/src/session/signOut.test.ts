import { describe, expect, it, vi } from "vitest";
import { signOutToHome } from "./signOut";

describe("signOutToHome", () => {
  it("meldet ab und wechselt danach zur Startseite", async () => {
    const signOut = vi.fn().mockResolvedValue(undefined);
    const navigateHome = vi.fn();

    await signOutToHome(signOut, navigateHome);

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(navigateHome).toHaveBeenCalledTimes(1);
    expect(signOut.mock.invocationCallOrder[0]).toBeLessThan(navigateHome.mock.invocationCallOrder[0]);
  });

  it("wechselt auch dann zur Startseite, wenn das Abmelden fehlschlägt", async () => {
    const signOut = vi.fn().mockRejectedValue(new Error("Netzwerk"));
    const navigateHome = vi.fn();

    await expect(signOutToHome(signOut, navigateHome)).resolves.toBeUndefined();

    expect(navigateHome).toHaveBeenCalledTimes(1);
  });
});
