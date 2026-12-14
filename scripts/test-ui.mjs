import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const base = process.env.TEST_BASE_URL || "http://localhost:3000";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 1100 },
  permissions: ["clipboard-read", "clipboard-write"],
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
async function accessibility(label) {
  await page.addScriptTag({ path: require.resolve("axe-core") });
  const r = await page.evaluate(() =>
    axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }),
  );
  assert.deepEqual(
    r.violations.map((v) => ({
      id: v.id,
      targets: v.nodes.map((n) => n.target),
    })),
    [],
    `${label}: accessibility`,
  );
}
await mkdir("test-results", { recursive: true });
try {
  await page.goto(base);
  await page
    .getByRole("heading", { name: "이웃의 이야기에, 나다운 한마디." })
    .waitFor();
  await accessibility("empty desktop");
  await page.screenshot({
    path: "test-results/desktop-empty.png",
    fullPage: true,
  });
  await page
    .getByLabel("내 블로그의 댓글 목록을 복사해서 붙여넣어 주세요.")
    .fill(
      "https://blog.naver.com/ddal_ki-\nhttps://blog.naver.com/friend_a\nhttps://m.blog.naver.com/friend_a/12345\nhttps://blog.naver.com/friend_b",
    );
  await page.getByRole("button", { name: "이웃 찾기" }).click();
  assert.equal(await page.locator(".neighbor").count(), 2);
  assert.equal(await page.locator(".neighbor input:checked").count(), 2);
  await page.getByRole("button", { name: "전체 해제" }).click();
  assert.equal(await page.locator(".neighbor input:checked").count(), 0);
  await page.getByLabel("블로그 주소 또는 아이디").fill("friend_c");
  await page.getByRole("button", { name: "직접 추가" }).click();
  assert.equal(await page.locator(".neighbor").count(), 3);
  await page
    .getByRole("button", { name: "어떻게 보일지 예시 둘러보기" })
    .click();
  assert.equal(await page.locator(".visit-card").count(), 2);
  const first = page.locator(".visit-card").first();
  await first
    .locator("textarea")
    .fill("수프와 사워도우 조합이 참 따뜻해 보여요 ㅎㅎ");
  await first.getByRole("button", { name: "수정 저장" }).click();
  await first.getByRole("button", { name: "댓글 복사" }).click();
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    "수프와 사워도우 조합이 참 따뜻해 보여요 ㅎㅎ",
  );
  await first.getByRole("button", { name: "답방 완료", exact: true }).click();
  assert.equal(await page.locator(".visit-card").count(), 1);
  await page.getByRole("button", { name: /^완료\d/ }).click();
  assert.equal(await page.locator(".visit-card").count(), 2);
  await page.getByRole("button", { name: /^전체\d/ }).click();
  await accessibility("results desktop");
  const dismiss = page.getByRole("button", { name: "알림 닫기" });
  if (await dismiss.isVisible()) await dismiss.click();
  await page.screenshot({
    path: "test-results/desktop-results.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "test-results/mobile-results.png",
    fullPage: true,
  });
  await accessibility("results mobile");
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    "No mobile horizontal overflow",
  );
  await page.getByRole("button", { name: "예시 닫기" }).click();
  assert.equal(await page.locator(".visit-card").count(), 0);
  await page
    .getByRole("button", { name: "연결 설정", exact: true })
    .first()
    .click();
  await page.getByRole("heading", { name: "내 공간을 준비해요" }).waitFor();
  await accessibility("settings mobile");
  await page.screenshot({
    path: "test-results/mobile-settings.png",
    fullPage: true,
  });
  const unauthorized = await context.request.get(`${base}/api/visits`);
  assert.equal(unauthorized.status(), 401);
  const crossOrigin = await context.request.post(`${base}/api/recommend`, {
    headers: { origin: "https://evil.test" },
    data: { blogId: "friend_a" },
  });
  assert.equal(crossOrigin.status(), 403);
  // Fixture-backed UI integration: no live AI calls or database mutations.
  let stored = [];
  const sent = [];
  await page.route("**/api/session", (route) =>
    route.fulfill({
      json: {
        configured: true,
        authenticated: true,
        ready: true,
        owner: "ddal_ki-",
        missing: [],
      },
    }),
  );
  await page.route("**/api/visits", async (route) => {
    if (route.request().method() === "PATCH") {
      const p = route.request().postDataJSON();
      stored = stored.map((v) =>
        `${v.blogId}:${v.postId}` === p.key
          ? { ...v, comment: p.comment, done: p.done }
          : v,
      );
      await route.fulfill({ json: { ok: true } });
    } else await route.fulfill({ json: stored });
  });
  await page.route("**/api/recommend", async (route) => {
    const body = route.request().postDataJSON();
    sent.push(body);
    if (body.blogId === "friend_b") {
      await route.fulfill({
        status: 422,
        json: { error: "본문을 읽지 못했어요." },
      });
      return;
    }
    const result = {
      blogId: "friend_a",
      postId: "12345",
      title: "테스트 수프 기록",
      url: "https://blog.naver.com/friend_a/12345",
      publishedAt: "",
      comment: "구운 양파 수프에 사워도우를 곁들이셨다니 든든하겠어요.",
      done: false,
      createdAt: "2026-12-14T00:00:00Z",
    };
    stored = [result];
    await route.fulfill({ json: result });
  });
  await page.reload();
  await page
    .getByLabel("내 블로그의 댓글 목록을 복사해서 붙여넣어 주세요.")
    .fill("https://blog.naver.com/friend_a\nhttps://blog.naver.com/friend_b");
  await page.getByRole("button", { name: "이웃 찾기" }).click();
  await page.getByRole("button", { name: "2명 댓글 추천받기" }).click();
  await page.getByText("본문을 읽지 못했어요.", { exact: true }).waitFor();
  assert.equal(await page.locator(".visit-card").count(), 1);
  assert.deepEqual(sent, [{ blogId: "friend_a" }, { blogId: "friend_b" }]);
  await page.locator(".visit-card textarea").fill("수정한 테스트 댓글이에요.");
  await page.getByRole("button", { name: "답방 완료", exact: true }).click();
  await page.getByText("답방 완료로 기록했어요.", { exact: false }).waitFor();
  await page.reload();
  await page.getByRole("button", { name: /^완료\d/ }).click();
  await page.locator(".visit-card textarea").waitFor();
  assert.equal(
    await page.locator(".visit-card textarea").inputValue(),
    "수정한 테스트 댓글이에요.",
  );
  assert.deepEqual(errors, []);
  console.log(
    "UI checks passed: extraction, selection, manual add, demo isolation, edit, copy, completion, filters, mobile overflow, settings, auth and origin.",
  );
} finally {
  await browser.close();
}
