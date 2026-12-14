import { MAX_COMMENT_PROMPT } from "@/lib/comment-prompt";
import { checkOrigin, readJson, requireAuth } from "@/lib/auth";
import { postKey, validBlogId } from "@/lib/blog-ids";
import { latestPost } from "@/lib/naver";
import { recommend } from "@/lib/ai";
import { generationLimit, rpc } from "@/lib/db";
import { AppError, errorResponse } from "@/lib/errors";
import type { Visit } from "@/lib/types";
export const runtime = "nodejs";
export const maxDuration = 120;
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    await requireAuth();
    const input = await readJson(request);
    if (typeof input?.blogId !== "string" || !validBlogId(input.blogId))
      throw new AppError("블로그 아이디를 확인해 주세요.");
    if (input.prompt !== undefined && (typeof input.prompt !== "string" || input.prompt.length > MAX_COMMENT_PROMPT))
      throw new AppError("프롬프트는 2,000자 이내로 입력해 주세요.");
    const id = input.blogId.toLowerCase();
    if (id === (process.env.OWNER_BLOG_ID || "ddal_ki-").toLowerCase())
      throw new AppError("내 블로그는 답방 목록에서 제외해요.");
    if (!process.env.AI_GATEWAY_API_KEY)
      throw new AppError("서버의 AI 연결 설정이 필요해요.", 503);
    const post = await latestPost(id);
    const key = postKey(post);
    const claim = await rpc<{ status: string; result?: Visit; token?: string }>(
      "berry_claim_fresh",
      {
        post_key: key,
        daily_limit: generationLimit("DAILY_GENERATION_LIMIT", 100),
        monthly_limit: generationLimit("MONTHLY_GENERATION_LIMIT", 1000),
      },
    );
    if (claim.status === "limit")
      throw new AppError(
        "오늘 또는 이번 달의 생성 한도에 도달했어요. 저장된 댓글은 계속 사용할 수 있어요.",
        429,
      );
    if (claim.status !== "claimed" || !claim.token)
      throw new AppError(
        "이미 이 글의 댓글을 만들고 있어요. 잠시 후 다시 확인해 주세요.",
        409,
      );
    try {
      const history = await rpc<Visit[]>("berry_history", {});
      const comment = await recommend(
        post,
        history.slice(0, 8).map((x) => x.comment),
        input.prompt,
      );
      const { text: _text, shared: _shared, ...publicPost } = post;
      const visit: Visit = {
        ...publicPost,
        comment,
        done: false,
        createdAt: new Date().toISOString(),
      };
      if (
        !(await rpc<boolean>("berry_finish", {
          post_key: key,
          token: claim.token,
          payload: visit,
        }))
      )
        throw new AppError(
          "저장 중 요청이 만료됐어요. 다시 확인해 주세요.",
          409,
        );
      return Response.json(visit);
    } catch (error) {
      // Failed attempts still consume quota, since a timed-out provider may have charged.
      await rpc("berry_finish", {
        post_key: key,
        token: claim.token,
        payload: null,
      }).catch(() => {});
      throw error;
    }
  } catch (error) {
    return errorResponse(error);
  }
}
