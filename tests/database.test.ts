import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("Postgres schema: quota, claims, cache, edits, history and anonymous isolation", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon; create role authenticated; create role service_role;",
    );
    await db.exec(await readFile("supabase/schema.sql", "utf8"));
    async function claim(key: string, daily = 2, monthly = 10) {
      const r = await db.query<{
        value: {
          status: string;
          token?: string;
          result?: { comment: string; done: boolean };
        };
      }>("select berry_claim($1,$2,$3) as value", [key, daily, monthly]);
      return r.rows[0].value;
    }
    const first = await claim("neighbor:12345");
    assert.equal(first.status, "claimed");
    assert.equal((await claim("neighbor:12345")).status, "busy");
    const bad = await db.query<{ ok: boolean }>(
      "select berry_finish($1,$2,$3) as ok",
      [
        "neighbor:12345",
        "00000000-0000-0000-0000-000000000000",
        JSON.stringify({ comment: "wrong" }),
      ],
    );
    assert.equal(bad.rows[0].ok, false);
    await db.query("select berry_finish($1,$2,$3)", [
      "neighbor:12345",
      first.token,
      JSON.stringify({
        comment: "첫 댓글",
        blogId: "neighbor",
        postId: "12345",
      }),
    ]);
    const cached = await claim("neighbor:12345", 0, 0);
    assert.equal(cached.status, "cached");
    assert.equal(cached.result?.comment, "첫 댓글");
    await db.query("select berry_edit($1,$2,$3)", [
      "neighbor:12345",
      "수정한 댓글",
      true,
    ]);
    const updated = await claim("neighbor:12345");
    assert.equal(updated.result?.done, true);
    assert.equal(updated.result?.comment, "수정한 댓글");
    const newPost = await claim("neighbor:12346");
    assert.equal(newPost.status, "claimed");
    assert.equal((await claim("neighbor:12347")).status, "limit");
    await db.query("select berry_finish($1,$2,$3)", [
      "neighbor:12346",
      newPost.token,
      null,
    ]);
    assert.equal(
      (await claim("neighbor:12346")).status,
      "limit",
      "failed AI attempt retains quota",
    );
    assert.equal(
      (await claim("neighbor:12347", 100, 2)).status,
      "limit",
      "monthly quota independent of daily quota",
    );
    const history = await db.query<{ value: unknown[] }>(
      "select berry_history() as value",
    );
    assert.equal(history.rows[0].value.length, 1);
    const fresh = await db.query<{ value: { status: string; token: string } }>(
      "select berry_claim_fresh($1,100,100) as value", ["neighbor:12345"],
    );
    assert.equal(fresh.rows[0].value.status, "claimed", "existing result is regenerated");
    const concurrent = await db.query<{ value: { status: string } }>(
      "select berry_claim_fresh($1,100,100) as value", ["neighbor:12345"],
    );
    assert.equal(concurrent.rows[0].value.status, "busy");
    await db.query("select berry_finish($1,$2,null)", ["neighbor:12345", fresh.rows[0].value.token]);
    const retained = await db.query<{ value: { comment: string; done: boolean }[] }>("select berry_history() as value");
    assert.equal(retained.rows[0].value[0].comment, "수정한 댓글", "failed regeneration preserves history");
    assert.equal(retained.rows[0].value[0].done, true);
    const retry = await db.query<{ value: { token: string } }>("select berry_claim_fresh($1,100,100) as value", ["neighbor:12345"]);
    await db.query("select berry_finish($1,$2,$3)", ["neighbor:12345", retry.rows[0].value.token, JSON.stringify({comment:"새로 생성한 댓글"})]);
    const regenerated = await db.query<{ value: { comment: string; done: boolean }[] }>("select berry_history() as value");
    assert.equal(regenerated.rows[0].value[0].comment, "새로 생성한 댓글");
    assert.equal(regenerated.rows[0].value[0].done, false);
    for (let i = 0; i < 21; i++) {
      const r = await db.query<{ ok: boolean }>(
        "select berry_login_attempt($1) as ok",
        ["same-ip-time"],
      );
      assert.equal(r.rows[0].ok, i < 20);
    }
    await db.exec("set role anon");
    await assert.rejects(() => db.query("select berry_history()"));
    await assert.rejects(() => db.query("select * from berry_posts"));
    await db.exec("reset role");
  } finally {
    await db.close();
  }
});
