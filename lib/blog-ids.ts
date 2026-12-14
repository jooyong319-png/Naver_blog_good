export const validBlogId = (id: string) =>
  /^[a-z0-9][a-z0-9_-]{1,49}$/i.test(id) &&
  !["postview", "postlist", "mylog", "blog", "prologue"].includes(
    id.toLowerCase(),
  );
export function blogIdFromUrl(value: string): string | null {
  try {
    const url = new URL(value.startsWith("//") ? `https:${value}` : value);
    if (
      !["https:", "http:"].includes(url.protocol) ||
      !["blog.naver.com", "m.blog.naver.com", "rss.blog.naver.com"].includes(
        url.hostname,
      )
    )
      return null;
    const id = (
      url.searchParams.get("blogId") ||
      url.pathname.split("/")[1] ||
      ""
    ).toLowerCase();
    return validBlogId(id) ? id : null;
  } catch {
    return null;
  }
}
export function extractBlogIds(
  text: string,
  owner: string,
  links: string[] = [],
) {
  const urls =
    text.match(
      /(?:https?:\/\/|\/\/)(?:m\.|rss\.)?blog\.naver\.com\/[^\s<>"'\])]+/gi,
    ) || [];
  const ids = [...urls, ...links]
    .map(blogIdFromUrl)
    .filter((id): id is string => !!id);
  return [...new Set(ids)].filter((id) => id !== owner.toLowerCase());
}
export function postKey(post: { blogId: string; postId: string }) {
  return `${post.blogId}:${post.postId}`;
}
