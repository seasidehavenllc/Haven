import { describe, it, expect, beforeAll } from "vitest";
import { prisma } from "../src/db";
import { buyer, getApp, seller } from "./helpers";
import { sendStreamReminders } from "../src/modules/streams";

beforeAll(async () => {
  await getApp();
});

const settle = () => new Promise((r) => setTimeout(r, 50));
const types = async (userId: string, streamId: string) =>
  (await prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "asc" } })).filter((n: any) => n.data?.streamId === streamId).map((n) => n.type);

describe("live show reminders", () => {
  it("announces a scheduled show to followers, reminds them once before it starts, and pings when live", async () => {
    const s = await seller();
    const fan = await buyer();
    const stranger = await buyer();
    const opted = await buyer();
    await fan.call("POST", `/users/${s.userId}/follow`);

    const when = new Date(Date.now() + 2 * 60 * 60_000);
    const st = (await s.call("POST", "/seller/streams", { title: "Friday drop", mode: "HUMAN", scheduledFor: when.toISOString() })).json;
    await settle();
    expect(await types(fan.userId, st.id)).toEqual(["stream.scheduled"]);
    expect(await types(stranger.userId, st.id)).toEqual([]);
    expect(await types(s.userId, st.id)).toEqual([]);

    // A non-follower opts in to this one show.
    expect((await opted.call("POST", `/streams/${st.id}/remind`)).json.remindMe).toBe(true);
    expect((await opted.call("GET", `/streams/${st.id}`)).json.remindMe).toBe(true);

    // Not due yet.
    await sendStreamReminders(new Date());
    expect(await types(fan.userId, st.id)).toEqual(["stream.scheduled"]);

    // 10 minutes before: reminder goes out once, even if the job runs twice.
    const soon = new Date(when.getTime() - 10 * 60_000);
    await sendStreamReminders(soon);
    await sendStreamReminders(soon);
    await settle();
    expect(await types(fan.userId, st.id)).toEqual(["stream.scheduled", "stream.reminder"]);
    expect(await types(opted.userId, st.id)).toEqual(["stream.reminder"]);
    const r = await prisma.notification.findFirst({ where: { userId: fan.userId, type: "stream.reminder" } });
    expect(r?.title).toContain("goes live in 10 min");

    await s.call("POST", `/seller/streams/${st.id}/start`);
    await settle();
    expect(await types(fan.userId, st.id)).toEqual(["stream.scheduled", "stream.reminder", "stream.live"]);
    expect(await types(opted.userId, st.id)).toEqual(["stream.reminder", "stream.live"]);
    expect(await types(stranger.userId, st.id)).toEqual([]);

    // Can't ask for a reminder once the show has started.
    expect((await stranger.call("POST", `/streams/${st.id}/remind`)).status).toBe(409);
  });

  it("skips the separate reminder when a show is scheduled inside the reminder window", async () => {
    const s = await seller();
    const fan = await buyer();
    await fan.call("POST", `/users/${s.userId}/follow`);
    const st = (await s.call("POST", "/seller/streams", { title: "Quick one", mode: "HUMAN", scheduledFor: new Date(Date.now() + 5 * 60_000).toISOString() })).json;
    await sendStreamReminders(new Date());
    await settle();
    expect(await types(fan.userId, st.id)).toEqual(["stream.scheduled"]);
  });

  it("lets a viewer cancel a reminder, and respects muting reminders", async () => {
    const s = await seller();
    const fan = await buyer();
    const opted = await buyer();
    await fan.call("POST", `/users/${s.userId}/follow`);
    await fan.call("PUT", "/me/notification-preferences", { push: true, email: true, mutedTypes: ["stream.reminder"] });
    const when = new Date(Date.now() + 60 * 60_000);
    const st = (await s.call("POST", "/seller/streams", { title: "Later", mode: "HUMAN", scheduledFor: when.toISOString() })).json;
    await opted.call("POST", `/streams/${st.id}/remind`);
    expect((await opted.call("DELETE", `/streams/${st.id}/remind`)).json.remindMe).toBe(false);
    await sendStreamReminders(new Date(when.getTime() - 5 * 60_000));
    await settle();
    expect(await types(fan.userId, st.id)).toEqual(["stream.scheduled"]);
    expect(await types(opted.userId, st.id)).toEqual([]);
  });
});
