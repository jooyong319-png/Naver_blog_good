export type Post = {
  blogId: string;
  postId: string;
  title: string;
  url: string;
  publishedAt: string;
  text: string;
  shared: boolean;
};
export type Visit = Omit<Post, "text" | "shared"> & {
  comment: string;
  done: boolean;
  createdAt: string;
  cached?: boolean;
};
export type Failure = { blogId: string; error: string };
export type Settings = {
  configured: boolean;
  authenticated: boolean;
  ready: boolean;
  owner: string;
  missing: string[];
};
