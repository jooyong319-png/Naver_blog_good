import { load } from "cheerio";
import { validBlogId, blogIdFromUrl } from "./blog-ids";
import { AppError } from "./errors";
import type { Post } from "./types";

async function fetchNaver(url: string) {
  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; BerryVisit/1.0)",
        Accept: "text/html,application/xml,application/json",
      },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error();
    const reader = response.body!.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 3_000_000) {
        await reader.cancel();
        throw new Error();
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString("utf8");
  } catch {
    throw new AppError(
      "네이버 공개 글에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.",
      502,
    );
  }
}
export function parseList(raw: string): {
  postId: string;
  title: string;
  publishedAt: string;
  shared: boolean;
} {
  let data;
  try {
    data = JSON.parse(raw.replace(/\\'/g, "'"));
  } catch {
    throw new AppError("최신 글 목록을 읽지 못했어요.");
  }
  const posts = data.postList;
  if (data.resultCode !== "S" || !Array.isArray(posts) || !posts.length)
    throw new AppError("최신 공개 글을 찾지 못했어요.");
  const latest = posts[0];
  if (
    !/^\d{5,20}$/.test(latest.logNo) ||
    latest.isPostBlocked ||
    latest.isPostNotOpen === "1"
  )
    throw new AppError("최신 글이 비공개이거나 접근이 제한돼 있어요.");
  let title = latest.title;
  try {
    title = decodeURIComponent(title.replace(/\+/g, " "));
  } catch {
    /* Keep original title. */
  }
  return {
    postId: latest.logNo,
    title: load(title).text(),
    publishedAt: latest.addDate || "",
    shared: latest.sourceCode != null && String(latest.sourceCode) !== "0",
  };
}
export function parseBody(html: string) {
  const $ = load(html);
  const content = $(".se-main-container").first().length
    ? $(".se-main-container").first()
    : $("#postViewArea").first();
  if (!content.length)
    throw new AppError(
      "글 본문을 읽지 못했어요. 비공개·삭제·접근 제한 글일 수 있어요.",
    );
  content
    .find(
      "script,style,iframe,.se-module-map,.se-module-oglink,.se-module-sticker,.se-module-image",
    )
    .remove();
  content.find("br").replaceWith("\n");
  content.find("p").append("\n");
  const text = content
    .text()
    .replace(/[\t \u00a0]+/g, " ")
    .replace(/\n\s*\n/g, "\n")
    .trim();
  if (text.length < 100)
    throw new AppError(
      "분석할 본문이 너무 짧아요. 사진만 있는 글은 추천을 만들지 않아요.",
    );
  const shared =
    $(".post_scrap, .scrap_source, .se-source").length > 0 ||
    /출처\s*[:：]/.test(text.slice(0, 500));
  return { text: text.slice(0, 14000), shared };
}
export async function latestPost(blogId: string): Promise<Post> {
  if (!validBlogId(blogId))
    throw new AppError("블로그 아이디를 확인해 주세요.");
  const [listResult, rssResult] = await Promise.allSettled([
    fetchNaver(
      `https://blog.naver.com/PostTitleListAsync.naver?blogId=${encodeURIComponent(blogId)}&viewdate=&currentPage=1&categoryNo=0&parentCategoryNo=0&countPerPage=5`,
    ),
    fetchNaver(`https://rss.blog.naver.com/${encodeURIComponent(blogId)}`),
  ]);
  if (listResult.status !== "fulfilled")
    throw new AppError(
      "최신 글 목록을 확인하지 못했어요. 오래된 RSS 글로 대신 추천하지 않아요.",
    );
  const latest = parseList(listResult.value);
  let publishedAt = latest.publishedAt;
  if (rssResult.status === "fulfilled") {
    const $ = load(rssResult.value, { xml: true });
    const items = $("item")
      .toArray()
      .map((el) => ({
        url: $(el).find("link").text(),
        date: $(el).find("pubDate").text(),
      }));
    const match = items.find(
      (item) =>
        blogIdFromUrl(item.url) === blogId &&
        new URL(item.url).pathname.split("/")[2] === latest.postId,
    );
    if (match) publishedAt = match.date;
    // IDs are monotonic for Naver posts. A newer RSS entry means list freshness is uncertain.
    if (
      items.some((item) => {
        try {
          const id = new URL(item.url).pathname.split("/")[2];
          return (
            blogIdFromUrl(item.url) === blogId &&
            /^\d+$/.test(id) &&
            BigInt(id) > BigInt(latest.postId)
          );
        } catch {
          return false;
        }
      })
    )
      throw new AppError(
        "RSS와 글 목록의 최신 글이 달라요. 잠시 후 다시 시도해 주세요.",
      );
  }
  if (latest.shared)
    throw new AppError(
      "최신 글이 공유 글이라 추천을 생략했어요. 원문을 직접 확인해 주세요.",
    );
  const html = await fetchNaver(
    `https://blog.naver.com/PostView.naver?blogId=${encodeURIComponent(blogId)}&logNo=${latest.postId}&redirect=Dlog&widgetTypeCall=true&directAccess=false`,
  );
  const body = parseBody(html);
  if (body.shared)
    throw new AppError(
      "공유 출처가 있는 글이라 추천을 생략했어요. 원문을 직접 확인해 주세요.",
    );
  return {
    blogId,
    ...latest,
    publishedAt,
    ...body,
    url: `https://blog.naver.com/${blogId}/${latest.postId}`,
  };
}
