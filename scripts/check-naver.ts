import { latestPost } from "../lib/naver";
// Public read-only smoke check. Does not call AI or write to a database.
async function main() {
  const ids = process.argv.slice(2);
  for (const id of ids.length ? ids : ["ddal_ki-", "binch__25", "j-dragon_"]) {
    try {
      const p = await latestPost(id);
      console.log(
        JSON.stringify({
          blogId: id,
          title: p.title,
          url: p.url,
          characters: p.text.length,
          publishedAt: p.publishedAt,
          shared: p.shared,
        }),
      );
    } catch (error) {
      console.log(
        JSON.stringify({ blogId: id, error: (error as Error).message }),
      );
    }
  }
}
void main();
