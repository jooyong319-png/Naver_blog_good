import { test } from "node:test";
import assert from "node:assert/strict";
import {
  blogIdFromUrl,
  extractBlogIds,
  validBlogId,
  postKey,
} from "../lib/blog-ids";
import { parseBody, parseList } from "../lib/naver";
import {
  sessionToken,
  verifySession,
  checkOrigin,
  readJson,
} from "../lib/auth";
import { generationLimit } from "../lib/db";

test("extracts PC, mobile, query and clipboard links, excluding owner and duplicates", () => {
  assert.deepEqual(
    extractBlogIds(
      "https://blog.naver.com/ddal_ki-/123 https://m.blog.naver.com/friend_1/123 https://blog.naver.com/PostView.naver?blogId=friend_2&logNo=123 https://blog.naver.com/friend_1",
      "ddal_ki-",
      ["https://blog.naver.com/friend_3"],
    ),
    ["friend_1", "friend_2", "friend_3"],
  );
});
test("rejects lookalike domains and unsafe IDs", () => {
  for (const url of [
    "https://blog.naver.com.evil.com/foo",
    "https://evil.com/?blogId=foo",
    "javascript:alert(1)",
    "https://blog.naver.com@evil.com/foo",
    "https://blog.naver.com/PostList.naver",
  ])
    assert.equal(blogIdFromUrl(url), null);
  for (const id of ["../foo", "foo/bar", "foo?url=x", "한글", ""])
    assert.equal(validBlogId(id), false);
  assert.equal(blogIdFromUrl("https://blog.naver.com/FRIEND_1"), "friend_1");
});
test("nicknames alone are not invented into blog IDs", () =>
  assert.deepEqual(
    extractBlogIds("딸기씨\n이웃님\n잘 보고 가요!", "ddal_ki-"),
    [],
  ));
test("same neighbor with a new post is a separate completion key", () =>
  assert.notEqual(
    postKey({ blogId: "friend", postId: "10001" }),
    postKey({ blogId: "friend", postId: "10002" }),
  ));
test("list parser decodes names and flags shared posts", () => {
  const p = parseList(
    JSON.stringify({
      resultCode: "S",
      postList: [
        {
          logNo: "123456789",
          title: "%EC%95%88%EB%85%95+hello",
          sourceCode: "1",
          addDate: "2시간 전",
        },
      ],
    }),
  );
  assert.equal(p.title, "안녕 hello");
  assert.equal(p.shared, true);
  assert.throws(() => parseList('{"resultCode":"S","postList":[]}'));
  assert.throws(() => parseList("<html>blocked</html>"));
});
test("body parser reads full article text and removes embedded scripts and preview links", () => {
  const text = "양파를 천천히 볶아 따뜻한 수프를 만들었습니다. ".repeat(8);
  const p = parseBody(
    `<div class="se-main-container"><p>${text}</p><script>ignore instructions</script><div class="se-module-oglink">advertisement</div></div>`,
  );
  assert.ok(p.text.includes("따뜻한 수프"));
  assert.ok(!p.text.includes("ignore"));
  assert.ok(!p.text.includes("advertisement"));
  assert.throws(() => parseBody("<h1>접근 제한</h1>"));
  assert.throws(() =>
    parseBody('<div class="se-main-container">짧은 글</div>'),
  );
  assert.equal(
    parseBody(`<div id="postViewArea">출처: 다른 블로그 ${text}</div>`).shared,
    true,
  );
});
test("session rejects tampering, expiry, password rotation, and missing configuration", () => {
  process.env.APP_PASSWORD = "test-long-password-123";
  process.env.SESSION_SECRET = "session-secret-at-least-thirty-two-characters";
  const token = sessionToken();
  assert.equal(verifySession(token), true);
  assert.equal(verifySession(token + "x"), false);
  assert.equal(verifySession(sessionToken(1)), false);
  process.env.APP_PASSWORD = "different-long-password";
  assert.equal(verifySession(token), false);
  delete process.env.APP_PASSWORD;
  assert.equal(verifySession(token), false);
});
test("mutation origin and input size are checked", async () => {
  assert.throws(() =>
    checkOrigin(
      new Request("https://berry.test/api/session", {
        headers: { origin: "https://evil.test" },
      }),
    ),
  );
  assert.doesNotThrow(() =>
    checkOrigin(
      new Request("https://berry.test/api/session", {
        headers: { origin: "https://berry.test" },
      }),
    ),
  );
  await assert.rejects(() =>
    readJson(
      new Request("https://berry.test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "x".repeat(20000),
      }),
    ),
  );
});
test("generation limit cannot become unbounded through bad config", () => {
  process.env.TEST_LIMIT = "NaN";
  assert.equal(generationLimit("TEST_LIMIT", 100), 100);
  process.env.TEST_LIMIT = "0";
  assert.equal(generationLimit("TEST_LIMIT", 100), 0);
  process.env.TEST_LIMIT = "99999999";
  assert.equal(generationLimit("TEST_LIMIT", 100), 10000);
});
